const express = require('express');
const multer = require('multer');
const { validateImage } = require('../services/uploadValidation');
const {
  scanReceipt: scanWithScanDocFlow,
  isConfigured: isScanDocFlowConfigured,
} = require('../services/scanDocFlowClient');
const { scanReceipt: scanWithLocalOcr } = require('../services/localOcrClient');
const { authMiddleware } = require('../middleware/auth');
const { expensiveOperationRateLimiter } = require('../middleware/rateLimiters');
const { getTrustedSubscriptionPlan, hasFeature, resolveFeatureAccess } = require('../services/subscriptionPlan');
const {
  getAiConsent,
  hasGroqConsent,
  hasScanDocFlowConsent,
  consentRequiredResponse,
} = require('../services/aiConsent');
const {
  getUsage,
  reserveFreeReceiptScan,
  commitFreeReceiptScan,
  releaseFreeReceiptScan,
} = require('../services/receiptQuota');

// 'local' = Tesseract + Groq on this server; anything else = ScanDocFlow API.
const OCR_PROVIDER = (process.env.OCR_PROVIDER || 'scandocflow').toLowerCase();

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 0, parts: 1, fieldNameSize: 64, fieldSize: 128, headerPairs: 20 },
});

const CLIENT_ERROR_STATUS = {
  unsupported_file_type: 422,
  unreadable_receipt: 422,
};

const isUsableReceipt = (parsed) => {
  if (!parsed || typeof parsed !== 'object') return false;
  const total = Number(parsed.total);
  if (Number.isFinite(total) && total > 0) return true;
  return Array.isArray(parsed.items) && parsed.items.some((item) => {
    if (!item) return false;
    if (String(item.name || '').trim()) return true;
    const price = Number(item.price);
    return Number.isFinite(price) && price > 0;
  });
};

router.get('/usage', authMiddleware, async (req, res) => {
  try {
    const plan = await getTrustedSubscriptionPlan(req.user.id);
    const usage = await getUsage(req.user.id);
    res.json({
      success: true,
      data: {
        plan,
        unlimited: hasFeature(plan, 'receipt_ocr'),
        ...usage,
      },
    });
  } catch (error) {
    console.error('Receipt usage error:', { code: error?.code, status: error?.status });
    res.status(500).json({
      success: false,
      error: 'Failed to load receipt scan usage',
    });
  }
});

function uploadReceipt(req, res, next) {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({ success: false, code: tooLarge ? 'file_too_large' : 'upload_failed', error: tooLarge ? 'Receipt images must be at most 8 MB.' : 'Invalid receipt upload.' });
  });
}

router.post('/scan', authMiddleware, expensiveOperationRateLimiter, uploadReceipt, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: 'Receipt image is required',
    });
  }

  if (OCR_PROVIDER !== 'local' && !isScanDocFlowConfigured()) {
    return res.status(503).json({
      success: false,
      code: 'ocr_unavailable',
      error: 'Receipt scanning is temporarily unavailable',
    });
  }

  let reservedFreeScan = false;

  try {
    req.file.mimetype = validateImage(req.file.buffer);
    const consent = await getAiConsent(req.user.id);
    const needsScanDocFlow = OCR_PROVIDER !== 'local';
    if (!hasGroqConsent(consent) || (needsScanDocFlow && !hasScanDocFlowConsent(consent))) {
      return consentRequiredResponse(res, needsScanDocFlow ? ['groq', 'scandocflow'] : ['groq']);
    }

    const hasProOcr = await resolveFeatureAccess(req.user.id, 'receipt_ocr');
    const plan = hasProOcr ? 'pro' : 'free';
    if (!hasProOcr) {
      const reservation = await reserveFreeReceiptScan(req.user.id);
      if (reservation.reason === 'in_progress') {
        return res.status(409).json({
          success: false,
          code: 'scan_in_progress',
          error: 'A receipt scan is already in progress',
          usage: reservation.usage,
        });
      }
      if (!reservation.allowed) {
        return res.status(402).json({
          success: false,
          code: 'upgrade_required',
          error: 'Receipt scanning requires Pro plan',
          usage: reservation.usage,
        });
      }
      reservedFreeScan = true;
    }

    const parsedReceipt = OCR_PROVIDER === 'local'
      ? await scanWithLocalOcr(req.file.buffer, { userId: req.user.id, plan })
      : await scanWithScanDocFlow(req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        userId: req.user.id,
        plan,
      });

    if (!isUsableReceipt(parsedReceipt)) {
      const error = new Error('Could not extract receipt details from this image');
      error.code = 'unreadable_receipt';
      throw error;
    }

    let usage;
    if (reservedFreeScan) {
      usage = await commitFreeReceiptScan(req.user.id);
      reservedFreeScan = false;
    } else {
      usage = await getUsage(req.user.id);
    }

    res.json({
      success: true,
      provider: OCR_PROVIDER,
      data: parsedReceipt,
      usage: {
        plan,
        unlimited: hasProOcr,
        ...usage,
      },
    });
  } catch (error) {
    if (reservedFreeScan) {
      try {
        await releaseFreeReceiptScan(req.user.id);
      } catch (releaseError) {
        console.error('Failed to release free receipt reservation:', { code: releaseError?.code, status: releaseError?.status });
      }
    }
    console.error('Receipt scan error:', { code: error?.code, status: error?.status });
    const clientStatus = CLIENT_ERROR_STATUS[error?.code];
    res.status(clientStatus ?? 502).json({
      success: false,
      code: clientStatus ? error.code : 'scan_failed',
      error: clientStatus ? error.message : 'Failed to scan receipt',
    });
  }
});

module.exports = router;
