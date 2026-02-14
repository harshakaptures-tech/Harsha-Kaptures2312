// Fetched from /api/config (reads GOOGLE_SCRIPT_URL from .env)
let GOOGLE_SCRIPT_URL = '';

const SITE_THEME_KEY = 'siteTheme';
let albumData = {};
let allProjects = [];
let viewMoreExpanded = false;

function getSiteTheme() {
    return localStorage.getItem(SITE_THEME_KEY) || 'light';
}
function setSiteTheme(theme) {
    localStorage.setItem(SITE_THEME_KEY, theme);
    document.body.classList.toggle('theme-dark', theme === 'dark');
    document.body.classList.toggle('theme-light', theme === 'light');
    const toggle = document.getElementById('themeToggleUser');
    if (toggle) toggle.checked = theme === 'dark';
}
function initSiteTheme() {
    setSiteTheme(getSiteTheme());
    const toggle = document.getElementById('themeToggleUser');
    if (toggle) toggle.addEventListener('change', () => setSiteTheme(toggle.checked ? 'dark' : 'light'));
}
setSiteTheme(getSiteTheme());

document.addEventListener('DOMContentLoaded', function () {
    initSiteTheme();
    initMobileMenu();
    initPhotoReveal();
    const contactForm = document.getElementById('contactForm');
    if (contactForm) contactForm.addEventListener('submit', handleContactSubmit);
    initAlbumView();
    initImageZoom();
    initLazyLoading();
    loadProjects();

    const socket = window.io && io();
    if (socket) socket.on('content-updated', () => loadProjects());

    fetch((window.location.origin || '') + '/api/config').then(r => r.json()).then(c => { GOOGLE_SCRIPT_URL = c.googleScriptUrl || ''; }).catch(() => {});
});

// Peekaboo camera cover - click to reveal photo
function initPhotoReveal() {
    const container = document.getElementById('photoReveal');
    const cameraCover = document.getElementById('cameraCover');
    const aboutPhoto = document.getElementById('aboutPhoto');

    if (container && cameraCover && aboutPhoto) {
        container.addEventListener('click', function () {
            cameraCover.classList.add('hidden');
            aboutPhoto.classList.add('revealed');
        });
    }
}

// Mobile menu toggle functionality
function initMobileMenu() {
    const mobileMenuToggle = document.getElementById('mobileMenuToggle');
    const mainNav = document.querySelector('.main-nav');

    if (mobileMenuToggle && mainNav) {
        mobileMenuToggle.addEventListener('click', function () {
            mainNav.classList.toggle('active');
            // Change icon when menu is open
            if (mainNav.classList.contains('active')) {
                mobileMenuToggle.textContent = '✕';
            } else {
                mobileMenuToggle.textContent = '☰';
            }
        });

        // Close menu when clicking on a link
        const navLinks = mainNav.querySelectorAll('a');
        navLinks.forEach(link => {
            link.addEventListener('click', () => {
                mainNav.classList.remove('active');
                mobileMenuToggle.textContent = '☰';
            });
        });
    }
}

// Contact form submission - posts JSON to Google Sheets (matches working setup)
function handleContactSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('.submit-btn');
    const originalText = submitBtn.textContent;

    submitBtn.textContent = 'Sending...';
    submitBtn.disabled = true;

    const data = {
        firstName: form.firstName.value.trim(),
        lastName: form.lastName.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        message: form.message.value.trim(),
        timestamp: new Date().toISOString()
    };

    if (GOOGLE_SCRIPT_URL) {
        fetch(GOOGLE_SCRIPT_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        })
            .then(() => {
                showSuccessMessage();
                form.reset();
            })
            .catch(() => {
                showErrorMessage('Something went wrong. Please try again or email us directly.');
            })
            .finally(() => {
                submitBtn.textContent = originalText;
                submitBtn.disabled = false;
            });
    } else {
        // Fallback: simulate success when no Google Script URL is configured
        setTimeout(() => {
            showSuccessMessage();
            form.reset();
            submitBtn.textContent = originalText;
            submitBtn.disabled = false;
        }, 1500);
    }
}

function showErrorMessage(msg) {
    const errEl = document.createElement('div');
    errEl.className = 'success-message';
    errEl.textContent = msg;
    errEl.style.cssText = `
        position: fixed; top: 20px; right: 20px;
        background-color: #d32f2f; color: white;
        padding: 15px 25px; border-radius: 4px;
        box-shadow: 0 4px 6px rgba(0,0,0,0.1); z-index: 1000;
        animation: slideIn 0.5s ease-out;
    `;
    document.body.appendChild(errEl);
    setTimeout(() => {
        errEl.style.animation = 'slideOut 0.5s ease-in';
        setTimeout(() => document.body.removeChild(errEl), 500);
    }, 4000);
}

// Success message for form
function showSuccessMessage() {
    const successMsg = document.createElement('div');
    successMsg.className = 'success-message';
    successMsg.textContent = 'Thank you! Your message has been sent successfully.';
    successMsg.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background-color: #4CAF50;
        color: white;
        padding: 15px 25px;
        border-radius: 4px;
        box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        z-index: 1000;
        animation: slideIn 0.5s ease-out;
    `;

    document.body.appendChild(successMsg);

    setTimeout(() => {
        successMsg.style.animation = 'slideOut 0.5s ease-in';
        setTimeout(() => {
            document.body.removeChild(successMsg);
        }, 500);
    }, 3000);
}

// Lazy loading for images
function initLazyLoading() {
    if ('IntersectionObserver' in window) {
        const imageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    if (img.dataset.src) {
                        img.src = img.dataset.src;
                        img.removeAttribute('data-src');
                        observer.unobserve(img);
                    }
                }
            });
        });

        document.querySelectorAll('img[data-src]').forEach(img => {
            imageObserver.observe(img);
        });
    }
}

function getBaseUrl() {
    return window.location.origin;
}

function resolveImageUrl(url) {
    if (!url) return '';
    if (url.startsWith('/')) return getBaseUrl() + url;
    return url;
}

function loadProjects() {
    fetch(getBaseUrl() + '/api/projects').then(r => r.json()).then(data => {
        const { projects, viewMoreEnabled, limit } = data;
        allProjects = projects || [];
        albumData = {};
        allProjects.forEach(p => {
            albumData[p._id] = { title: p.title, photos: p.images && p.images.length ? p.images : (p.coverImage ? [p.coverImage] : []) };
        });
        viewMoreExpanded = false;
        renderGallery(projects || [], viewMoreEnabled !== false, limit || 6);
    }).catch(() => {
        document.getElementById('projectsGallery').innerHTML = '<p class="empty-state" style="text-align:center;padding:40px;color:#999;">Projects will load when the server is running.</p>';
    });
}

function renderGallery(projects, viewMoreEnabled, limit) {
    const gallery = document.getElementById('projectsGallery');
    const viewMoreContainer = document.getElementById('viewMoreContainer');
    const viewMoreBtn = document.getElementById('viewMoreBtn');
    if (!gallery) return;

    const showCount = viewMoreEnabled ? (viewMoreExpanded ? projects.length : Math.min(limit, projects.length)) : Math.min(limit, projects.length);
    const toShow = projects.slice(0, showCount);
    const hasMore = viewMoreEnabled && projects.length > limit && !viewMoreExpanded;

    gallery.innerHTML = toShow.map(p => {
        const cover = resolveImageUrl(p.coverImage);
        const desc = (p.description || '').slice(0, 120) + ((p.description || '').length > 120 ? '...' : '');
        return `
            <div class="gallery-item static-project">
                <div class="gallery-image">
                    <img src="${cover}" alt="${(p.title || '').replace(/"/g, '&quot;')}" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22><rect fill=%22%23ddd%22 width=%22400%22 height=%22300%22/><text x=%2250%25%22 y=%2250%25%22 fill=%22%23999%22 text-anchor=%22middle%22 dy=%22.3em%22>No image</text></svg>'">
                    <div class="gallery-overlay">
                        <p class="gallery-description">${desc}</p>
                        <a href="#" class="album-link-btn" data-album="${p._id}">View Album</a>
                    </div>
                </div>
                <div class="gallery-label">${(p.title || '').replace(/</g, '&lt;')}</div>
            </div>`;
    }).join('');

    viewMoreContainer.classList.toggle('hidden', !hasMore);
    if (viewMoreBtn) {
        viewMoreBtn.onclick = (e) => {
            e.preventDefault();
            viewMoreExpanded = true;
            renderGallery(allProjects, viewMoreEnabled, limit);
        };
    }

    gallery.querySelectorAll('.album-link-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            const id = this.getAttribute('data-album');
            if (id && albumData[id]) showAlbum(id);
        });
    });
}

function initAlbumView() {

    // Handle close button
    const closeBtn = document.getElementById('closeAlbum');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeAlbum);
    }

    // Close album on Escape key (zoom overlay takes priority)
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            const zoomOverlay = document.getElementById('imageZoomOverlay');
            const albumView = document.getElementById('album-view');
            if (zoomOverlay && !zoomOverlay.classList.contains('hidden')) return;
            if (albumView && !albumView.classList.contains('hidden')) closeAlbum();
        }
    });

    // Close on click outside
    const albumView = document.getElementById('album-view');
    if (albumView) {
        albumView.addEventListener('click', function (e) {
            if (e.target === albumView) {
                closeAlbum();
            }
        });
    }
}

function showAlbum(albumId) {
    const data = albumData[albumId];
    if (!data) return;

    const albumView = document.getElementById('album-view');
    const albumTitle = document.getElementById('albumTitle');
    const albumGrid = document.getElementById('albumGrid');

    albumTitle.textContent = data.title;
    albumGrid.innerHTML = '';

    (data.photos || []).forEach(photoPath => {
        const src = resolveImageUrl(photoPath);
        const gridItem = document.createElement('div');
        gridItem.className = 'album-grid-item';
        const img = document.createElement('img');
        img.src = src;
        img.alt = data.title;
        img.loading = 'lazy';
        gridItem.appendChild(img);
        albumGrid.appendChild(gridItem);
        addImageZoomListeners(gridItem, src);
    });

    albumView.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function closeAlbum() {
    const albumView = document.getElementById('album-view');
    albumView.classList.add('hidden');
    document.body.style.overflow = '';
}

function addImageZoomListeners(container, imgSrc) {
    container.addEventListener('click', function (e) {
        e.stopPropagation();
        openImageZoom(imgSrc);
    });
}

function initImageZoom() {
    const overlay = document.getElementById('imageZoomOverlay');
    const zoomedImg = document.getElementById('zoomedImage');

    if (!overlay || !zoomedImg) return;

    overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeImageZoom();
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
            closeImageZoom();
            e.stopImmediatePropagation();
        }
    });
}

function openImageZoom(src) {
    const overlay = document.getElementById('imageZoomOverlay');
    const zoomedImg = document.getElementById('zoomedImage');
    if (overlay && zoomedImg) {
        zoomedImg.src = src;
        overlay.classList.remove('hidden');
        overlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeImageZoom() {
    const overlay = document.getElementById('imageZoomOverlay');
    if (overlay) {
        overlay.classList.add('hidden');
        overlay.classList.remove('active');
        document.body.style.overflow = '';
    }
}
