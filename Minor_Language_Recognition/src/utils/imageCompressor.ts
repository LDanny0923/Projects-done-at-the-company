const MAX_SIZE = 2 * 1024 * 1024; // 2MB

export const compressImage = (file: File, maxSize = MAX_SIZE): Promise<File> => {
  return new Promise((resolve, reject) => {
    if (file.size <= maxSize) {
      resolve(file);
      return;
    }

    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      reject(new Error('无法获取 Canvas 上下文'));
      return;
    }

    img.onload = () => {
      const ratio = Math.sqrt(maxSize / file.size);
      const newWidth = Math.max(Math.floor(img.width * ratio), 1);
      const newHeight = Math.max(Math.floor(img.height * ratio), 1);

      canvas.width = newWidth;
      canvas.height = newHeight;
      ctx.drawImage(img, 0, 0, newWidth, newHeight);

      const compress = (quality: number) => {
        canvas.toBlob(
          (blob) => {
            if (!blob) { reject(new Error('图片压缩失败')); return; }
            if (blob.size <= maxSize || quality <= 0.1) {
              resolve(new File([blob], file.name, { type: 'image/jpeg', lastModified: Date.now() }));
            } else {
              compress(quality - 0.1);
            }
          },
          'image/jpeg',
          quality
        );
      };
      compress(0.9);
    };

    img.onerror = () => reject(new Error('图片加载失败'));

    const reader = new FileReader();
    reader.onload = (e) => { img.src = e.target?.result as string; };
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
};

export const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result as string);
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
};
