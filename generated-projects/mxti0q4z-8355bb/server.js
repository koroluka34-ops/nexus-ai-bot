const express = require('express');
const session = require('express-session');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Hard‑coded product catalog
const PRODUCTS = [
  { id: 1, name: 'Red T‑Shirt', price: 19.99, image: '/images/red-shirt.png' },
  { id: 2, name: 'Blue Jeans', price: 49.99, image: '/images/blue-jeans.png' },
  { id: 3, name: 'Sneakers', price: 79.99, image: '/images/sneakers.png' }
];

app.use(bodyParser.json());
app.use(session({
  secret: 'simple-store-secret',
  resave: false,
  saveUninitialized: true
}));

app.use(express.static(path.join(__dirname, 'public')));

// API: get product list
app.get('/api/products', (req, res) => {
  res.json(PRODUCTS);
});

// Ensure cart exists in session
function getCart(req) {
  if (!req.session.cart) req.session.cart = [];
  return req.session.cart;
}

// API: get current cart
app.get('/api/cart', (req, res) => {
  res.json(getCart(req));
});

// API: add item to cart
app.post('/api/cart/add', (req, res) => {
  const { productId, quantity } = req.body;
  const prod = PRODUCTS.find(p => p.id === productId);
  if (!prod) return res.status(400).json({ error: 'Invalid product' });
  const cart = getCart(req);
  const existing = cart.find(i => i.product.id === productId);
  if (existing) {
    existing.quantity += quantity;
  } else {
    cart.push({ product: prod, quantity });
  }
  res.json(cart);
});

// API: checkout (clear cart)
app.post('/api/cart/checkout', (req, res) => {
  req.session.cart = [];
  res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});