const SECURITY_PATTERNS = [
  String.raw`\b(?:verification|security|authentication|login|sign[- ]?in)\s+(?:code|password)\b[^\n\r]{0,32}?\b(?=[A-Z0-9]{0,9}[0-9])[A-Z0-9]{4,10}\b`,
  String.raw`\bone[-\s]?time\s+(?:password|passcode|code)\b[^\n\r]{0,24}?\b(?=[A-Z0-9]{0,9}[0-9])[A-Z0-9]{4,10}\b`,
  String.raw`\botp(?:\s+(?:is|code))?[\s:=-]{0,12}[0-9]{4,8}(?![0-9])`,
  String.raw`\b[0-9]{4,8}\s+(?:is\s+)?(?:your\s+)?(?:one[-\s]?time|verification|security|otp)\b`,
  String.raw`\b(?:your|temporary|new)\s+(?:pin|passcode)\s*(?:is\s*)?[:=-]?\s*[0-9]{4,8}(?![0-9])`,
  String.raw`\b(?:pin\s+code|passcode)\s*(?:is\s*)?[:=-]?\s*[0-9]{4,8}(?![0-9])`,
  String.raw`\byour\s+(?!(?:transaction|reference|order|tracking|promo)\b)(?:[a-z]+\s+){0,2}code\s*(?:is\s*)?[:=-]?\s*(?=[A-Z0-9]{0,9}[0-9])[A-Z0-9]{4,10}\b`,
  String.raw`код\s+(?:подтверждения|проверки|авторизации|входа)[^\n\r]{0,24}?[0-9]{4,8}(?![0-9])`,
  String.raw`(?<![\p{L}\p{N}])код(?:\s+для\s+(?:входа|подтверждения|оплаты))?\s*[:-]?\s*[0-9]{4,8}(?![0-9])`,
  String.raw`пароль\s*[:-]?\s*[0-9]{4,8}(?![0-9])`,
  String.raw`никому\s+не\s+(?:сообщайте|говорите|передавайте)`,
  String.raw`(?<![\p{L}\p{N}])կոդ(?:ը)?\s*[:՝-]?\s*[0-9]{4,8}(?![0-9])`,
  String.raw`(?:հաստատման|մուտքի|անվտանգության)\s+կոդ[^\n\r]{0,24}?[0-9]{4,8}(?![0-9])`,
].map((pattern) => new RegExp(pattern, 'iu'));

function containsSecurityCode(body) {
  const text = [body.title, body.subtitle, body.message].filter((value) => typeof value === 'string').join('\n').normalize('NFKC');
  return SECURITY_PATTERNS.some((pattern) => pattern.test(text));
}

module.exports = { containsSecurityCode };
