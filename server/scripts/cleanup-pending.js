import mongoose from 'mongoose';
import { Order } from '../src/models/Order.js';
import { Cart } from '../src/models/Cart.js';

await mongoose.connect('mongodb://127.0.0.1:27017/vendora');

const orderResult = await Order.deleteMany({ status: 'pending_payment' });
console.log('Deleted pending orders:', orderResult.deletedCount);

const cartResult = await Cart.updateMany({}, { $set: { items: [] } });
console.log('Cleared carts:', cartResult.modifiedCount);

await mongoose.disconnect();
console.log('Done.');
process.exit(0);