// Mobile navigation toggle
const navToggle = document.getElementById('navToggle');
const navMenu = document.getElementById('navMenu');
navToggle.addEventListener('click', () => {
    navMenu.querySelector('ul').classList.toggle('show');
    // Animate hamburger
    navToggle.classList.toggle('open');
});

// Optional: close menu when a link is clicked (mobile)
navMenu.addEventListener('click', (e) => {
    if (e.target.tagName === 'A' && window.innerWidth <= 768) {
        navMenu.querySelector('ul').classList.remove('show');
        navToggle.classList.remove('open');
    }
});

// Add smooth scroll fallback for older browsers (already handled by CSS, but keep for completeness)
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        const targetId = this.getAttribute('href').substring(1);
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
            e.preventDefault();
            targetEl.scrollIntoView({ behavior: 'smooth' });
        }
    });
});
