import { ApiError } from '../utils/ApiError.js';
import { getVendorByUserId } from '../services/vendor.service.js';

// Gate for endpoints that require an approved vendor (product/order writes
// in later steps). Loads the Vendor doc onto req.vendor.
export const requireApprovedVendor = async (req, _res, next) => {
  try {
    const vendor = await getVendorByUserId(req.user.id);
    if (!vendor) return next(ApiError.forbidden('No vendor application on file'));
    if (vendor.status !== 'approved') {
      return next(
        ApiError.forbidden(`Vendor account is ${vendor.status}, not approved`),
      );
    }
    req.vendor = vendor;
    next();
  } catch (err) {
    next(err);
  }
};
