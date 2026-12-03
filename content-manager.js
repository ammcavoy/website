// Generic Content Manager - Handles CRUD operations for any tab
class TabContentManager {
    constructor(tabConfig) {
        this.tabConfig = tabConfig;
        this.tabId = tabConfig.id;
        this.editMode = false;
        this.currentItem = null;
        this.allItems = [];
        this.selectedPhotos = [];
        this.existingPhotos = [];
        this.coverPhotoIndex = 0;
        this.existingGpxFiles = [];
        this.newGpxFiles = [];
        this.gpxFilesToRemove = [];

        this.initializeEventListeners();
    }

    initializeEventListeners() {
        // Form submission
        const form = document.getElementById(`${this.tabId}-form`);
        if (form) {
            form.addEventListener('submit', (e) => this.handleSubmit(e));
        }

        // Photo file selection
        const photoInput = document.getElementById(`${this.tabId}-photo-files`);
        if (photoInput) {
            photoInput.addEventListener('change', (e) => {
                const files = Array.from(e.target.files);
                this.selectedPhotos = [...this.selectedPhotos, ...files];
                this.displayPhotoGrid();
            });
        }

        // GPX file selection
        const gpxInput = document.getElementById(`${this.tabId}-gpx-files`);
        if (gpxInput) {
            gpxInput.addEventListener('change', async (e) => {
                const files = Array.from(e.target.files);
                for (const file of files) {
                    const analysis = await this.analyzeGpxFile(file);
                    this.newGpxFiles.push({
                        file: file,
                        type: analysis.type,
                        label: analysis.label
                    });
                }
                this.displayGpxFiles();
            });
        }

        // Setup drag-and-drop for photos
        this.setupPhotoDragDrop();

        // Date range auto-fill
        const startDateInput = document.getElementById(`${this.tabId}-start-date`);
        if (startDateInput) {
            startDateInput.addEventListener('change', () => {
                const startDate = startDateInput.value;
                const endDateField = document.getElementById(`${this.tabId}-end-date`);
                if (startDate && endDateField && !endDateField.value) {
                    endDateField.value = startDate;
                    endDateField.min = startDate;
                    setTimeout(() => endDateField.focus(), 100);
                } else if (startDate && endDateField) {
                    endDateField.min = startDate;
                }
            });
        }
    }

    setupPhotoDragDrop() {
        const dropZone = document.getElementById(`${this.tabId}-photo-drop-zone`);
        if (!dropZone) return;

        dropZone.addEventListener('dragenter', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        dropZone.addEventListener('dragleave', (e) => {
            if (e.target === dropZone) {
                dropZone.classList.remove('drag-over');
            }
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');

            const files = Array.from(e.dataTransfer.files).filter(file =>
                file.type.startsWith('image/')
            );

            if (files.length > 0) {
                this.selectedPhotos = [...this.selectedPhotos, ...files];
                this.displayPhotoGrid();
            }
        });

        // Make entire drop zone clickable
        dropZone.addEventListener('click', (e) => {
            if (!e.target.classList.contains('browse-btn')) {
                document.getElementById(`${this.tabId}-photo-files`).click();
            }
        });
    }

    async analyzeGpxFile(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = function(e) {
                const content = e.target.result;
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(content, 'text/xml');

                const waypoints = xmlDoc.getElementsByTagName('wpt');
                const tracks = xmlDoc.getElementsByTagName('trk');
                const routes = xmlDoc.getElementsByTagName('rte');

                let type = 'route';
                let label = file.name.replace('.gpx', '');

                if (waypoints.length > 0 && tracks.length === 0 && routes.length === 0) {
                    type = 'waypoints';
                    label = label.includes('waypoint') || label.includes('camp') ? label : 'Waypoints';
                } else if (tracks.length > 0 || routes.length > 0) {
                    type = 'route';
                    label = label.includes('route') || label.includes('track') ? label : 'Route';
                }

                resolve({ type, label });
            };
            reader.readAsText(file);
        });
    }

    displayPhotoGrid() {
        const preview = document.getElementById(`${this.tabId}-photo-preview`);
        const coverGroup = document.getElementById(`${this.tabId}-cover-photo-group`);

        preview.innerHTML = '';

        const allPhotos = [...this.existingPhotos, ...this.selectedPhotos];

        if (allPhotos.length === 0) {
            coverGroup.style.display = 'none';
            return;
        }

        coverGroup.style.display = 'block';

        allPhotos.forEach((photo, index) => {
            const item = document.createElement('div');
            item.className = 'photo-item';
            if (index === this.coverPhotoIndex) {
                item.classList.add('cover');
            }

            const isExisting = index < this.existingPhotos.length;

            if (isExisting) {
                item.innerHTML = `
                    <img src="${photo}" alt="Photo ${index + 1}">
                    <button type="button" class="remove-btn" onclick="tabManagers['${this.tabId}'].removePhoto(${index})">&times;</button>
                    ${index === this.coverPhotoIndex ? '<div class="cover-badge">COVER</div>' : ''}
                `;
            } else {
                const fileIndex = index - this.existingPhotos.length;
                const reader = new FileReader();
                reader.onload = (e) => {
                    item.innerHTML = `
                        <img src="${e.target.result}" alt="Photo ${index + 1}">
                        <button type="button" class="remove-btn" onclick="tabManagers['${this.tabId}'].removePhoto(${index})">&times;</button>
                        ${index === this.coverPhotoIndex ? '<div class="cover-badge">COVER</div>' : ''}
                    `;
                };
                reader.readAsDataURL(this.selectedPhotos[fileIndex]);
            }

            item.onclick = (e) => {
                if (!e.target.classList.contains('remove-btn')) {
                    this.setCoverPhoto(index);
                }
            };

            preview.appendChild(item);
        });
    }

    setCoverPhoto(index) {
        this.coverPhotoIndex = index;
        this.displayPhotoGrid();
    }

    removePhoto(index) {
        const isExisting = index < this.existingPhotos.length;

        if (isExisting) {
            this.existingPhotos.splice(index, 1);
        } else {
            const fileIndex = index - this.existingPhotos.length;
            this.selectedPhotos.splice(fileIndex, 1);
        }

        // Adjust cover photo index if necessary
        if (this.coverPhotoIndex >= (this.existingPhotos.length + this.selectedPhotos.length)) {
            this.coverPhotoIndex = Math.max(0, this.existingPhotos.length + this.selectedPhotos.length - 1);
        }

        this.displayPhotoGrid();
    }

    displayGpxFiles() {
        const container = document.getElementById(`${this.tabId}-gpx-files-container`);
        const listDiv = document.getElementById(`${this.tabId}-existing-gpx-list`);

        const allGpxFiles = [
            ...this.existingGpxFiles.filter(gpx => !this.gpxFilesToRemove.includes(gpx.url)),
            ...this.newGpxFiles
        ];

        if (allGpxFiles.length === 0) {
            listDiv.style.display = 'none';
            return;
        }

        listDiv.style.display = 'block';
        container.innerHTML = '';

        // Display existing files
        this.existingGpxFiles.forEach((gpx) => {
            if (this.gpxFilesToRemove.includes(gpx.url)) return;

            const item = document.createElement('div');
            item.className = 'gpx-file-item';

            const fileName = gpx.url.split('/').pop();
            const icon = gpx.type === 'waypoints' ? '⛺' : '📍';
            const typeLabel = gpx.type === 'waypoints' ? 'Waypoints' : 'Route';

            item.innerHTML = `
                <div class="gpx-file-name">
                    <span class="gpx-file-icon">${icon}</span>
                    <span><strong>${typeLabel}:</strong> ${fileName}</span>
                </div>
                <button type="button" class="gpx-remove-btn" onclick="tabManagers['${this.tabId}'].removeExistingGpx('${gpx.url}')">Remove</button>
            `;

            container.appendChild(item);
        });

        // Display new files
        this.newGpxFiles.forEach((gpx, index) => {
            const item = document.createElement('div');
            item.className = 'gpx-file-item';

            const icon = gpx.type === 'waypoints' ? '⛺' : '📍';
            const typeLabel = gpx.type === 'waypoints' ? 'Waypoints' : 'Route';

            item.innerHTML = `
                <div class="gpx-file-name">
                    <span class="gpx-file-icon">${icon}</span>
                    <span><strong>${typeLabel}:</strong> ${gpx.file.name} <em style="color: green;">(new)</em></span>
                </div>
                <button type="button" class="gpx-remove-btn" onclick="tabManagers['${this.tabId}'].removeNewGpx(${index})">Remove</button>
            `;

            container.appendChild(item);
        });
    }

    removeExistingGpx(url) {
        this.gpxFilesToRemove.push(url);
        this.displayGpxFiles();
    }

    removeNewGpx(index) {
        this.newGpxFiles.splice(index, 1);
        this.displayGpxFiles();
    }

    async loadItemsList() {
        try {
            const data = await readRepoJson(this.tabConfig.dataFile).catch(() => ({}));
            this.allItems = data.adventures || data.entries || data[this.tabId] || [];

            const select = document.getElementById(`${this.tabId}-existing-items`);
            select.innerHTML = '<option value="">-- Choose an item --</option>';

            this.allItems.forEach((item, index) => {
                const option = document.createElement('option');
                option.value = index;
                option.textContent = item.title;
                select.appendChild(option);
            });
        } catch (error) {
            console.error('Error loading items:', error);
        }
    }

    async loadItemForEdit() {
        const index = document.getElementById(`${this.tabId}-existing-items`).value;
        if (index === '') {
            document.getElementById(`${this.tabId}-delete-section`).style.display = 'none';
            return;
        }

        document.getElementById(`${this.tabId}-delete-section`).style.display = 'block';

        this.currentItem = this.allItems[index];

        // Populate form fields
        document.getElementById(`${this.tabId}-id`).value = this.currentItem.id;
        document.getElementById(`${this.tabId}-title`).value = this.currentItem.title;
        document.getElementById(`${this.tabId}-description`).value = this.currentItem.description;
        document.getElementById(`${this.tabId}-youtube-url`).value = this.currentItem.youtubeUrl || '';

        // Handle categories
        const categories = Array.isArray(this.currentItem.categories) ?
            this.currentItem.categories :
            (this.currentItem.category ? [this.currentItem.category] : []);

        document.querySelectorAll(`input[name="${this.tabId}-categories"]`).forEach(cb => cb.checked = false);

        categories.forEach(cat => {
            const checkbox = document.getElementById(`${this.tabId}-category-${cat}`);
            if (checkbox) checkbox.checked = true;
        });

        // Handle dates
        updateDateFieldsForTab(this.tabId);
        if (this.currentItem.startDate && this.currentItem.endDate) {
            document.getElementById(`${this.tabId}-start-date`).value = this.currentItem.startDate;
            document.getElementById(`${this.tabId}-end-date`).value = this.currentItem.endDate;
        } else if (this.currentItem.date) {
            document.getElementById(`${this.tabId}-date`).value = this.currentItem.date;
        }

        // Load existing photos
        this.existingPhotos = this.currentItem.photos || [];
        const coverPhoto = this.currentItem.coverPhoto;
        this.coverPhotoIndex = this.existingPhotos.indexOf(coverPhoto);
        if (this.coverPhotoIndex === -1) this.coverPhotoIndex = 0;

        // Load existing GPX files
        this.existingGpxFiles = [];
        this.newGpxFiles = [];
        this.gpxFilesToRemove = [];

        if (this.currentItem.gpxFile) {
            this.existingGpxFiles.push({
                url: this.currentItem.gpxFile,
                label: 'Route',
                type: 'route'
            });
        }

        if (this.currentItem.waypointsFile) {
            this.existingGpxFiles.push({
                url: this.currentItem.waypointsFile,
                label: 'Waypoints',
                type: 'waypoints'
            });
        }

        if (this.currentItem.gpxFiles && Array.isArray(this.currentItem.gpxFiles)) {
            this.existingGpxFiles = this.currentItem.gpxFiles.map(gpx => ({
                url: gpx.url || gpx.file,
                label: gpx.label || 'GPS Data',
                type: gpx.type || 'route'
            }));
        }

        this.displayGpxFiles();
        this.displayPhotoGrid();
    }

    resetForm() {
        document.getElementById(`${this.tabId}-form`).reset();
        this.selectedPhotos = [];
        this.existingPhotos = [];
        this.existingGpxFiles = [];
        this.newGpxFiles = [];
        this.gpxFilesToRemove = [];
        this.coverPhotoIndex = 0;
        this.currentItem = null;
        this.displayPhotoGrid();
        this.displayGpxFiles();
    }

    async handleSubmit(e) {
        e.preventDefault();

        if (!githubToken) {
            alert('Please save your GitHub token first');
            return;
        }

        const id = document.getElementById(`${this.tabId}-id`).value.trim();
        const title = document.getElementById(`${this.tabId}-title`).value.trim();
        const description = document.getElementById(`${this.tabId}-description`).value.trim();

        // Validate ID format
        if (!/^[a-z0-9-]+$/.test(id)) {
            alert('Item ID must contain only lowercase letters, numbers, and hyphens');
            return;
        }

        // Get selected categories
        const categories = Array.from(document.querySelectorAll(`input[name="${this.tabId}-categories"]:checked`))
            .map(cb => cb.value);

        if (categories.length === 0) {
            alert('Please select at least one category');
            return;
        }

        // Get dates
        let dateData = {};
        const needsRange = categories.some(cat => ['camping', 'hut-trips', 'other'].includes(cat));
        if (needsRange) {
            dateData.startDate = document.getElementById(`${this.tabId}-start-date`).value;
            dateData.endDate = document.getElementById(`${this.tabId}-end-date`).value;
        } else {
            dateData.date = document.getElementById(`${this.tabId}-date`).value;
        }

        // Get YouTube URL if provided
        const youtubeUrl = document.getElementById(`${this.tabId}-youtube-url`).value.trim();

        const allPhotos = [...this.existingPhotos, ...this.selectedPhotos];

        if (allPhotos.length === 0 && !this.editMode) {
            alert('Please select at least one photo');
            return;
        }

        // Build item object
        const item = {
            id: id,
            title: title,
            categories: categories,
            ...dateData,
            description: description,
            coverPhoto: null,
            gpxFiles: [],
            photos: []
        };

        if (youtubeUrl) {
            item.youtubeUrl = youtubeUrl;
        }

        const remainingExisting = this.existingGpxFiles.filter(gpx => !this.gpxFilesToRemove.includes(gpx.url));

        try {
            await this.uploadToGitHub(item, this.newGpxFiles, this.selectedPhotos, this.existingPhotos, remainingExisting);
        } catch (error) {
            hideProgress();
            alert(`Upload failed: ${error.message}`);
            console.error('Upload error:', error);
        }
    }

    // Read the current item list from the repo through the API (fresh, not the cached deployed copy)
    async readItemsFromRepo() {
        try {
            const data = await readRepoJson(this.tabConfig.dataFile);
            return data.adventures || data.entries || data[this.tabId] || [];
        } catch (error) {
            console.log('Data file not found, starting fresh');
            return [];
        }
    }

    // Only files inside the item's own folder may be deleted along with it
    ownsFile(itemId, path) {
        return typeof path === 'string' && path.startsWith(`${this.tabId}/${itemId}/`);
    }

    async uploadToGitHub(item, newGpxFilesList, newPhotos, existingPhotos, remainingGpxFiles) {
        loadGitHubConfig();
        showProgress('Preparing upload...', 0);

        showProgress('Reading data file...', 10);
        const items = await this.readItemsFromRepo();
        const previous = items.find(a => a.id === item.id) || null;

        const treeItems = [];
        const stamp = Date.now();

        // Upload new GPX files
        const gpxFilesArray = [];
        for (let i = 0; i < newGpxFilesList.length; i++) {
            const gpxData = newGpxFilesList[i];
            showProgress(`Uploading GPX file ${i + 1}/${newGpxFilesList.length}...`, 15 + (i / newGpxFilesList.length) * 15);

            const gpxPath = `${this.tabId}/${item.id}/${gpxData.type}-${stamp}-${i}.gpx`;
            const gpxBlob = await createBlob(await readFileAsBase64(gpxData.file));
            treeItems.push({ path: gpxPath, sha: gpxBlob.sha, mode: '100644', type: 'blob' });
            gpxFilesArray.push({ url: gpxPath, label: gpxData.label, type: gpxData.type });
        }
        remainingGpxFiles.forEach(gpx => gpxFilesArray.push({ url: gpx.url, label: gpx.label, type: gpx.type }));
        item.gpxFiles = gpxFilesArray;

        // Upload new photos. Names carry a timestamp so re-editing an item can
        // never overwrite an existing photo-N / cover file.
        const finalPhotos = [];
        let coverPhotoPath = '';
        const total = newPhotos.length + existingPhotos.length;

        let savedBytes = 0;
        for (let i = 0; i < newPhotos.length; i++) {
            const photo = newPhotos[i];
            const base = 30 + (i / Math.max(total, 1)) * 40;

            showProgress(`Preparing photo ${i + 1}/${newPhotos.length}...`, base);
            const prepared = await prepareImageForUpload(photo);
            savedBytes += prepared.originalBytes - prepared.bytes;

            const globalIndex = existingPhotos.length + i;
            const isCover = globalIndex === this.coverPhotoIndex;
            const filename = isCover ? `cover-${stamp}.${prepared.ext}` : `photo-${stamp}-${i + 1}.${prepared.ext}`;
            const photoPath = `${this.tabId}/${item.id}/${filename}`;

            showProgress(`Uploading photo ${i + 1}/${newPhotos.length} (${formatBytes(prepared.bytes)}${prepared.resized ? `, was ${formatBytes(prepared.originalBytes)}` : ''})...`, base + 2);
            const sha = await uploadFileBlob(photo, prepared);
            treeItems.push({ path: photoPath, sha: sha, mode: '100644', type: 'blob' });

            finalPhotos.push(photoPath);
            if (isCover) coverPhotoPath = photoPath;
        }

        // Keep the existing photos that were not removed
        existingPhotos.forEach((photoPath, i) => {
            if (i === this.coverPhotoIndex && !coverPhotoPath) {
                coverPhotoPath = photoPath;
            }
            if (!finalPhotos.includes(photoPath)) {
                finalPhotos.push(photoPath);
            }
        });

        // Cover photo first
        if (coverPhotoPath) {
            const filtered = finalPhotos.filter(p => p !== coverPhotoPath);
            finalPhotos.splice(0, finalPhotos.length, coverPhotoPath, ...filtered);
        }

        item.coverPhoto = coverPhotoPath || finalPhotos[0] || null;
        item.photos = finalPhotos;

        // Delete the files this edit dropped (photos removed in the grid, GPX
        // files removed from the list), but only inside the item's folder.
        if (previous) {
            const keptGpx = new Set(gpxFilesArray.map(g => g.url));
            const previousGpx = [
                ...(previous.gpxFiles || []).map(g => g.url || g.file),
                previous.gpxFile,
                previous.waypointsFile
            ].filter(Boolean);
            const removed = [
                ...(previous.photos || []).filter(p => !finalPhotos.includes(p)),
                ...previousGpx.filter(u => !keptGpx.has(u))
            ].filter(path => this.ownsFile(item.id, path));

            new Set(removed).forEach(path => {
                treeItems.push({ path: path, sha: null, mode: '100644', type: 'blob' });
            });
        }

        // Update or add the item
        showProgress('Updating item list...', 75);
        const existingIndex = items.findIndex(a => a.id === item.id);
        if (existingIndex >= 0) {
            items[existingIndex] = item;
        } else {
            items.push(item);
        }

        const updatedData = {};
        updatedData[this.getDataKey()] = items;
        const jsonBlob = await createBlob(encodeBase64Utf8(JSON.stringify(updatedData, null, 2)));
        treeItems.push({ path: this.tabConfig.dataFile, sha: jsonBlob.sha, mode: '100644', type: 'blob' });

        const label = this.tabConfig.label.toLowerCase();
        const commitMessage = this.editMode ? `Update ${label}: ${item.title}` : `Add ${label}: ${item.title}`;
        const newCommit = await commitTree(treeItems, commitMessage, message => showProgress(message, 90));

        showProgress(savedBytes > 0 ? `Upload complete! Photos resized, ${formatBytes(savedBytes)} saved.` : 'Upload complete!', 100);
        setTimeout(() => {
            hideProgress();
            this.showSuccess(item, newCommit.sha);
        }, 1500);
    }

    getDataKey() {
        // Determine the JSON key for items
        // Check if tab config specifies a dataKey
        if (this.tabConfig.dataKey) {
            return this.tabConfig.dataKey;
        }
        // Backward compatibility: adventures uses 'adventures', all others use 'entries'
        if (this.tabId === 'adventures') return 'adventures';
        return 'entries';
    }

    showSuccess(item, commitSha) {
        const outputSection = document.getElementById(`${this.tabId}-output-section`);
        const jsonOutput = document.getElementById(`${this.tabId}-json-output`);
        const githubLink = document.getElementById(`${this.tabId}-github-link`);

        jsonOutput.textContent = JSON.stringify(item, null, 2);

        const repoUrl = `https://github.com/${githubConfig.owner}/${githubConfig.repo}`;
        githubLink.innerHTML = `
            <a href="${repoUrl}/commit/${commitSha}" target="_blank">View commit on GitHub</a><br>
            <a href="${repoUrl}/tree/${githubConfig.branch}/${this.tabId}/${item.id}" target="_blank">View item files</a>
        `;

        outputSection.classList.add('active');
        outputSection.scrollIntoView({ behavior: 'smooth' });

        // Reset form
        this.resetForm();

        // Reload items list
        this.loadItemsList();
    }

    async deleteItem() {
        if (!this.currentItem) {
            alert('No item selected');
            return;
        }

        const confirmed = confirm(`Are you sure you want to delete "${this.currentItem.title}" and its photos and GPX files? This action cannot be undone.`);
        if (!confirmed) return;

        if (!githubToken) {
            alert('Please save your GitHub token first');
            return;
        }

        try {
            loadGitHubConfig();
            showProgress('Deleting item...', 0);

            showProgress('Reading item list...', 20);
            const existing = await this.readItemsFromRepo();
            const removed = existing.find(itm => itm.id === this.currentItem.id);
            const items = existing.filter(itm => itm.id !== this.currentItem.id);

            showProgress('Updating item list...', 50);
            const updatedData = {};
            updatedData[this.getDataKey()] = items;
            const jsonBlob = await createBlob(encodeBase64Utf8(JSON.stringify(updatedData, null, 2)));
            const treeItems = [{ path: this.tabConfig.dataFile, sha: jsonBlob.sha, mode: '100644', type: 'blob' }];

            // Remove the item's own files (photos and GPX) along with the entry
            if (removed) {
                const files = [
                    ...(removed.photos || []),
                    removed.coverPhoto,
                    ...(removed.gpxFiles || []).map(g => g.url || g.file),
                    removed.gpxFile,
                    removed.waypointsFile
                ].filter(path => this.ownsFile(removed.id, path));
                new Set(files).forEach(path => {
                    treeItems.push({ path: path, sha: null, mode: '100644', type: 'blob' });
                });
            }

            await commitTree(treeItems, `Delete ${this.tabConfig.label.toLowerCase()}: ${this.currentItem.title}`, message => showProgress(message, 80));

            showProgress('Complete!', 100);
            setTimeout(() => {
                hideProgress();
                alert('Item deleted successfully!');
                this.resetForm();
                this.loadItemsList();
                document.getElementById(`${this.tabId}-existing-items`).value = '';
                document.getElementById(`${this.tabId}-delete-section`).style.display = 'none';
            }, 1000);

        } catch (error) {
            hideProgress();
            alert(`Delete failed: ${error.message}`);
            console.error('Delete error:', error);
        }
    }
}
