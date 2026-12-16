const fs = require('fs');
const uad = JSON.parse(fs.readFileSync('resources/uad/uad_lists.json', 'utf8'));
const ids = [
  'com.android.dialer', 'com.samsung.android.dialer', 'com.google.android.dialer',
  'com.android.emergency', 'com.samsung.android.incallui', 'com.android.incallui',
  'com.samsung.android.messaging', 'com.google.android.apps.messaging', 'com.android.mms',
  'com.android.contacts', 'com.samsung.android.app.contacts', 'com.android.settings',
  'com.android.systemui', 'com.google.android.gms', 'com.android.vending',
  'com.google.android.gsf', 'com.samsung.android.kgclient', 'com.sec.android.app.clockpackage',
  'com.samsung.android.app.clock', 'com.sec.android.app.camera', 'com.sec.android.gallery3d',
  'com.android.providers.telephony', 'com.samsung.android.app.telephonyui',
  'com.google.android.apps.wellbeing', 'com.samsung.android.app.tips',
];
for (const id of ids) {
  const u = uad[id];
  console.log((u ? u.removal : 'NO-UAD').padEnd(13), id, '|', u ? u.list : '');
}
