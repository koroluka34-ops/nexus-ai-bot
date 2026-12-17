// Simple smooth‑scroll fallback for browsers that lack native support.
// The CSS `scroll-behavior: smooth` handles most modern browsers.

document.addEventListener('DOMContentLoaded', function () {
    const links = document.querySelectorAll('a[href^="#"]');
    links.forEach(link => {
        link.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href').substring(1);
            const targetEl = document.getElementById(targetId);
            if (targetEl) {
                e.preventDefault();
                const topOffset = targetEl.getBoundingClientRect().top + window.pageYOffset - 60; // offset for navbar
                window.scrollTo({
                    top: topOffset,
                    behavior: 'smooth'
                });
            }
        });
    });
});