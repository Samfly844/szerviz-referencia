// Egyszeri futtatás: node scripts/setup-r2-cors.js
// Beállítja az R2 bucket CORS-t, hogy a Capacitor mobil app (https://localhost)
// közvetlenül PUT-olhasson fájlokat az R2-be (presigned URL-en keresztül).

const { S3Client, PutBucketCorsCommand, GetBucketCorsCommand } = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');

// .env / .env.local betöltése (dotenv nélkül)
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
  return true;
}

const root = path.join(__dirname, '..');
const loaded =
  loadEnvFile(path.join(root, '.env.local')) ||
  loadEnvFile(path.join(root, '.env'));
if (loaded) console.log('✓ .env betöltve');
else console.warn('⚠ .env nem található — system env változókat használom');

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, NEXT_PUBLIC_APP_URL } = process.env;

if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET_NAME) {
  console.error('❌ Hiányzó R2 env változók: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME');
  process.exit(1);
}

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

const allowedOrigins = [
  'https://localhost',        // Capacitor Android (androidScheme: https)
  'http://localhost',         // Capacitor Android fallback
  'capacitor://localhost',    // iOS Capacitor
  'ionic://localhost',        // Ionic fallback
  'http://localhost:3000',    // Local fejlesztés
];
if (NEXT_PUBLIC_APP_URL) allowedOrigins.push(NEXT_PUBLIC_APP_URL);

async function main() {
  console.log(`\nBucket: ${R2_BUCKET_NAME}`);
  console.log('Engedélyezett originek:', allowedOrigins.join(', '));

  try {
    await r2.send(new PutBucketCorsCommand({
      Bucket: R2_BUCKET_NAME,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: allowedOrigins,
            AllowedMethods: ['GET', 'PUT', 'HEAD'],
            AllowedHeaders: ['*'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }));
    console.log('\n✅ R2 CORS sikeresen beállítva!\n');

    const result = await r2.send(new GetBucketCorsCommand({ Bucket: R2_BUCKET_NAME }));
    console.log('Érvényes CORS szabályok:');
    console.log(JSON.stringify(result.CORSRules, null, 2));
  } catch (err) {
    console.error('\n❌ Hiba:', err.message);
    if (err.Code) console.error('   Kód:', err.Code);
    process.exit(1);
  }
}

main();
