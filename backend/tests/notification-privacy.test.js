const { test } = require('node:test');
const assert = require('node:assert/strict');
const fixtures = require('./fixtures/notification-privacy.json');
const { containsSecurityCode } = require('../services/notificationPrivacy');

for (const [index, fixture] of fixtures.entries()) {
  test(`synthetic notification ${index + 1} ${fixture.blocked ? 'blocks security content' : 'preserves payment parsing'}`, () => {
    assert.equal(containsSecurityCode({ title: '', subtitle: '', message: fixture.text }), fixture.blocked);
  });
}
