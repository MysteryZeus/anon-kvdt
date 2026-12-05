
let fileContent = '';
let fileName = '';

const fileInput = document.getElementById('fileInput');
const processBtn = document.getElementById('processBtn');
const downloadBtn = document.getElementById('downloadBtn');

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        const file = e.target.files[0];
        fileName = file.name;
        const reader = new FileReader();

        reader.onload = (event) => {
            fileContent = event.target.result;
            processBtn.disabled = false;
            downloadBtn.disabled = true;
            showStats(fileContent, file.name, file.size);
        };

        reader.onerror = () => {
            processBtn.disabled = true;
            hideStats();
        };

        // KVDT-Dateien sind gemäß Datensatzbeschreibung ISO 8859-15 kodiert (FK 9106 = 4)
        reader.readAsText(file, 'ISO-8859-15');
    } else {
        processBtn.disabled = true;
        downloadBtn.disabled = true;
        fileContent = '';
        fileName = '';
        hideStats();
    }
});

processBtn.addEventListener('click', () => {
    if (!fileContent) return;

    fileContent = fileContent
        .split('\n')
        .map(line => line.substring(0, 7))
        .join('\n');

    downloadBtn.disabled = false;
    processBtn.disabled = true;
});

const statsCard = document.getElementById('statsCard');
const statsContent = document.getElementById('statsContent');

function showStats(text, name, size) {
    try {
        statsContent.innerHTML = renderStats(computeStats(text, name, size));
    } catch (err) {
        console.error(err);
        statsContent.innerHTML = '<p class="text-warning mb-0">Die Datei konnte nicht als KVDT-Datei ausgewertet werden.</p>';
    }
    statsCard.hidden = false;
}

function hideStats() {
    statsCard.hidden = true;
    statsContent.innerHTML = '';
}

downloadBtn.addEventListener('click', () => {
    const element = document.createElement('a');
    const file = new Blob([fileContent], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = `anon_${fileName}`;
    element.click();
});