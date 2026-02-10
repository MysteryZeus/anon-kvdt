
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
        };
        
        reader.onerror = () => {
            processBtn.disabled = true;
        };
        
        reader.readAsText(file);
    } else {
        processBtn.disabled = true;
        downloadBtn.disabled = true;
        fileContent = '';
        fileName = '';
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

downloadBtn.addEventListener('click', () => {
    const element = document.createElement('a');
    const file = new Blob([fileContent], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = `anon_${fileName}`;
    element.click();
});