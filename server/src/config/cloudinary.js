import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';

let configured = false;

export function configureCloudinary() {
  if (configured) return cloudinary;
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
  configured = true;
  return cloudinary;
}

// Lazy-configure on first import so tests using STORAGE_DRIVER=memory don't
// have to set Cloudinary creds.
configureCloudinary();

export { cloudinary };
export default cloudinary;
