// Load home page content from configuration
async function loadHomeContent() {
    try {
        const response = await fetch('home-config.json');
        const config = await response.json();

        // Hero: photo, title and intro lines (one <p> per line of hero.text)
        const hero = config.hero || {};
        const heroPhoto = document.getElementById('home-hero-photo');
        if (heroPhoto && hero.image) {
            heroPhoto.src = hero.image;
        }
        const heroTitle = document.getElementById('home-hero-title');
        if (heroTitle && hero.title) {
            heroTitle.textContent = hero.title;
        }
        const heroText = document.getElementById('home-hero-text');
        if (heroText && hero.text) {
            heroText.querySelectorAll('p').forEach(p => p.remove());
            hero.text.split('\n').map(line => line.trim()).filter(Boolean).forEach(line => {
                const p = document.createElement('p');
                p.textContent = line;
                heroText.appendChild(p);
            });
        }

        // About section: paragraphs separated by blank lines
        const aboutText = document.querySelector('.about-text');
        if (aboutText && config.about) {
            aboutText.innerHTML = '';
            config.about.split('\n\n').forEach(text => {
                const p = document.createElement('p');
                p.textContent = text;
                aboutText.appendChild(p);
            });
        }

        // Professional background
        if (config.professionalBackground) {
            const bg = config.professionalBackground;
            const highlightsList = document.querySelector('.about-highlights ul');
            if (highlightsList) {
                highlightsList.innerHTML = '';
                [['Current', bg.current], ['Education', bg.education], ['Specialties', bg.specialties], ['Technologies', bg.technologies]].forEach(([label, text]) => {
                    const li = document.createElement('li');
                    const strong = document.createElement('strong');
                    strong.textContent = `${label}: `;
                    li.appendChild(strong);
                    li.appendChild(document.createTextNode(text || ''));
                    highlightsList.appendChild(li);
                });
            }
        }

    } catch (error) {
        console.error('Error loading home page content:', error);
    }
}

// Load content when page loads
document.addEventListener('DOMContentLoaded', loadHomeContent);
