import multer from 'multer';
import { extname } from 'node:path';

const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const prefix = (buffer, signature) => buffer.subarray(0, signature.length).equals(signature);
const imageTypes = {
  'image/jpeg': { extensions: ['.jpeg', '.jpg'], matches: (buffer) => prefix(buffer, JPEG) },
  'image/png': { extensions: ['.png'], matches: (buffer) => prefix(buffer, PNG) },
  'image/gif': { extensions: ['.gif'], matches: (buffer) => /^GIF8[79]a$/.test(buffer.toString('latin1', 0, 6)) },
  'image/webp': { extensions: ['.webp'], matches: (buffer) => buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP' },
};
const typeError = 'Choose a JPEG, PNG, GIF or WebP image.';
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const parse = multer({
  storage: multer.memoryStorage(),
  // Busboy emits the limit event at the boundary, so allow exactly 5 MiB.
  limits: { fileSize: MAX_IMAGE_SIZE + 1, fieldSize: 64 * 1024, fields: 7, parts: 9 },
  fileFilter(_req, file, callback) {
    const type = imageTypes[file.mimetype];
    if (type?.extensions?.includes(extname(file.originalname).toLowerCase())) return callback(null, true);
    callback(Object.assign(new Error(typeError), { code: 'INVALID_IMAGE_TYPE' }));
  },
}).single('image');

export function parsePostImage(req, res, next) {
  parse(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'The image must be 5 MiB or smaller.' });
    if (error?.code === 'LIMIT_FIELD_VALUE') return res.status(413).json({ message: 'A post field is too large.' });
    if (error?.code === 'INVALID_IMAGE_TYPE' || (req.file && !imageTypes[req.file.mimetype].matches(req.file.buffer))) {
      return res.status(415).json({ message: typeError });
    }
    if (error) return res.status(400).json({ message: 'Invalid post upload.' });
    next();
  });
}
