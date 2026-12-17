document.addEventListener('DOMContentLoaded', function () {
    const donateBtn = document.getElementById('donateBtn');
    donateBtn.addEventListener('click', function () {
        // In a real project this would redirect to a payment gateway.
        // Here we just show a friendly modal/alert.
        alert('Спасибо за ваш интерес! В данный момент система донатов находится в разработке.');
    });
});
