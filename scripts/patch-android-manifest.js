/**
 * Injeta automaticamente as permissões de GPS, Câmera e Armazenamento no AndroidManifest.xml
 * gerado pelo Capacitor antes da compilação do APK.
 */
const fs = require('fs');
const path = require('path');

const manifestPath = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  console.error('AndroidManifest.xml não encontrado em:', manifestPath);
  process.exit(1);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.CAMERA',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE'
];

const toInsert = requiredPermissions
  .filter((perm) => !xml.includes(perm))
  .map((perm) => {
    if (perm === 'android.permission.WRITE_EXTERNAL_STORAGE') {
      return `    <uses-permission android:name="${perm}" android:maxSdkVersion="29" />`;
    }
    return `    <uses-permission android:name="${perm}" />`;
  });

if (toInsert.length > 0) {
  xml = xml.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.INTERNET" />\n' + toInsert.join('\n')
  );
  console.log('Permissões Android adicionadas com sucesso:', toInsert.length);
} else {
  console.log('Todas as permissões Android já estão presentes.');
}

if (!xml.includes('android.hardware.camera')) {
  xml = xml.replace(
    '<application',
    '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application'
  );
}

fs.writeFileSync(manifestPath, xml, 'utf8');
