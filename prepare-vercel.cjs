const {randomBytes} = require('node:crypto');
const {writeFileSync} = require('node:fs');
const {join} = require('node:path');
require('./build-menu.cjs');

writeFileSync(join(__dirname, 'staff', 'session-key.txt'), randomBytes(32).toString('hex'), {mode: 0o600});
