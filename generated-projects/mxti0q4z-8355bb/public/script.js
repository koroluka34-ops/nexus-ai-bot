document.addEventListener('DOMContentLoaded', () => {
  const productsContainer = document.getElementById('products');
  const cartSection = document.getElementById('cart');
  const cartCountSpan = document.getElementById('cart-count');
  const cartItemsUl = document.getElementById('cart-items');
  const totalP = document.getElementById('total');
  const viewCartBtn = document.getElementById('view-cart');
  const closeCartBtn = document.getElementById('close-cart');
  const checkoutBtn = document.getElementById('checkout');

  async function loadProducts() {
    const res = await fetch('/api/products');
    const products = await res.json();
    productsContainer.innerHTML = '';
    products.forEach(p => {
      const div = document.createElement('div');
      div.className = 'product';
      div.innerHTML = `
        <img src="${p.image}" alt="${p.name}" />
        <h3>${p.name}</h3>
        <p>Цена: $${p.price.toFixed(2)}</p>
        <button data-id="${p.id}">В корзину</button>
      `;
      const btn = div.querySelector('button');
      btn.addEventListener('click', () => addToCart(p.id, 1));
      productsContainer.appendChild(div);
    });
  }

  async function refreshCart() {
    const res = await fetch('/api/cart');
    const cart = await res.json();
    cartItemsUl.innerHTML = '';
    let total = 0;
    cart.forEach(item => {
      const li = document.createElement('li');
      li.textContent = `${item.product.name} × ${item.quantity} = $${(item.product.price * item.quantity).toFixed(2)}`;
      cartItemsUl.appendChild(li);
      total += item.product.price * item.quantity;
    });
    totalP.textContent = `Итого: $${total.toFixed(2)}`;
    cartCountSpan.textContent = cart.reduce((sum, i) => sum + i.quantity, 0);
  }

  async function addToCart(productId, quantity) {
    await fetch('/api/cart/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, quantity })
    });
    await refreshCart();
  }

  viewCartBtn.addEventListener('click', async () => {
    await refreshCart();
    cartSection.classList.remove('hidden');
  });

  closeCartBtn.addEventListener('click', () => {
    cartSection.classList.add('hidden');
  });

  checkoutBtn.addEventListener('click', async () => {
    await fetch('/api/cart/checkout', { method: 'POST' });
    await refreshCart();
    alert('Спасибо за покупку!');
    cartSection.classList.add('hidden');
  });

  loadProducts();
});