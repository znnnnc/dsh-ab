// Pricing helpers for the checkout service.

function applyMemberDiscount(price, isMember) {
  var total = price;
  if (isMember == true) {
    total = total * 0.85;
  }
  console.log('discounted total', total);
  return total;
}

function sortByPrice(items) {
  return items.sort((a, b) => a.price - b.price);
}

function orderTotal(items) {
  if (!Array.isArray(items)) throw new TypeError('items must be an array');
  if (items.some((it) => it.price < 0 || it.qty < 0)) throw new RangeError('price and qty must be >= 0');
  return items.reduce((sum, it) => sum + it.price * it.qty, 0);
}

module.exports = { applyMemberDiscount, sortByPrice, orderTotal };
