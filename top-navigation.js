// Top & Bottom Navigation Active State and Forms Menu Logic
function getCurrentPageName() {
    return window.location.pathname.split('/').pop() || 'index.html';
}

function initTopNav() {
    const path = getCurrentPageName();
    const isFormPage = path === 'webform1.html' || path === 'webform2.html';

    let activeId = '';
    if (path === 'index.html' || path === '') activeId = 'nav-dashboard';
    else if (isFormPage) activeId = 'nav-forms';
    else if (path === 'roster.html') activeId = 'nav-roster';
    else if (path === 'info.html') activeId = 'nav-info';

    if (activeId) {
        const el = document.getElementById(activeId);
        if (el) el.classList.add('active');
    }

    if (isFormPage) {
        document.querySelectorAll('#top-forms-menu .nav-dropdown-item').forEach(item => {
            if (item.getAttribute('data-form-page') === path) {
                item.classList.add('active');
            }
        });
    }
}

function initBottomNavState() {
    const path = getCurrentPageName();
    const isFormPage = path === 'webform1.html' || path === 'webform2.html';

    document.querySelectorAll('.bottom-nav .nav-item').forEach(item => {
        const itemPage = item.getAttribute('href');
        if (itemPage && itemPage === path) {
            item.classList.add('active');
        }
    });

    if (isFormPage) {
        const mobileFormsBtn = document.getElementById('mobile-nav-forms');
        if (mobileFormsBtn) mobileFormsBtn.classList.add('active');

        document.querySelectorAll('#bottom-forms-menu .bottom-nav-forms-item').forEach(item => {
            if (item.getAttribute('data-form-page') === path) {
                item.classList.add('active');
            }
        });
    }
}

function closeFormsMenus() {
    const topDropdown = document.getElementById('nav-forms-dropdown');
    const topTrigger = document.getElementById('nav-forms');
    if (topDropdown) topDropdown.classList.remove('open');
    if (topTrigger) topTrigger.setAttribute('aria-expanded', 'false');

    const bottomMenu = document.getElementById('bottom-forms-menu');
    const bottomTrigger = document.getElementById('mobile-nav-forms');
    if (bottomMenu) bottomMenu.classList.remove('open');
    if (bottomTrigger) bottomTrigger.setAttribute('aria-expanded', 'false');
}

function bindNavMenuEvents() {
    if (window.__resqNavMenuBound) return;
    window.__resqNavMenuBound = true;

    document.addEventListener('click', (e) => {
        const topTrigger = e.target.closest('#nav-forms');
        if (topTrigger) {
            e.preventDefault();
            e.stopPropagation();
            const dropdown = document.getElementById('nav-forms-dropdown');
            const isOpen = dropdown && dropdown.classList.contains('open');
            closeFormsMenus();
            if (dropdown && !isOpen) {
                dropdown.classList.add('open');
                topTrigger.setAttribute('aria-expanded', 'true');
            }
            return;
        }

        const mobileTrigger = e.target.closest('#mobile-nav-forms');
        if (mobileTrigger) {
            e.preventDefault();
            e.stopPropagation();
            const menu = document.getElementById('bottom-forms-menu');
            const isOpen = menu && menu.classList.contains('open');
            closeFormsMenus();
            if (menu && !isOpen) {
                menu.classList.add('open');
                mobileTrigger.setAttribute('aria-expanded', 'true');
            }
            return;
        }

        if (!e.target.closest('#top-forms-menu') && !e.target.closest('#bottom-forms-menu')) {
            closeFormsMenus();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeFormsMenus();
        }
    });
}

function observeBottomNavContainer() {
    const container = document.getElementById('navbar-container');
    if (!container) return;

    initBottomNavState();

    const observer = new MutationObserver(() => {
        initBottomNavState();
    });
    observer.observe(container, { childList: true });
}

function loadTopNav() {
    bindNavMenuEvents();
    observeBottomNavContainer();

    const container = document.getElementById('topnav-container');
    if (!container) return;

    fetch('top-navigation.html?t=' + Date.now())
        .then(res => {
            if (!res.ok) throw new Error('Top navigation fetch failed');
            return res.text();
        })
        .then(html => {
            container.innerHTML = html;
            initTopNav();
        })
        .catch(() => {});
}

// Global initialization
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadTopNav);
} else {
    loadTopNav();
}
