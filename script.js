const navbar = document.querySelector('.navbar');
const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.nav-links');
const filterButtons = document.querySelectorAll('.filter-button');
const seatCards = document.querySelectorAll('.seat-card');
const filterResult = document.querySelector('.filter-result');

function updateNavbar() {
    navbar.classList.toggle('is-scrolled', window.scrollY > 24);
}

function closeMenu() {
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'เปิดเมนู');
    navigation.classList.remove('is-open');
}

window.addEventListener('scroll', updateNavbar, { passive: true });
updateNavbar();

menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'เปิดเมนู' : 'ปิดเมนู');
    navigation.classList.toggle('is-open', !isOpen);
});

navigation.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeMenu);
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closeMenu();
    }
});

filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
        const filter = button.dataset.filter;
        let visibleCount = 0;

        filterButtons.forEach((filterButton) => {
            const isActive = filterButton === button;
            filterButton.classList.toggle('is-active', isActive);
            filterButton.setAttribute('aria-pressed', String(isActive));
        });

        seatCards.forEach((seat) => {
            const isVisible = filter === 'all' || seat.dataset.refresh === filter;
            seat.hidden = !isVisible;
            if (isVisible) {
                visibleCount += 1;
            }
        });

        filterResult.textContent = `แสดง ${visibleCount} จาก ${seatCards.length} เครื่อง`;
    });
});
