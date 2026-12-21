
import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

const uploadDirectory = path.join(
  process.cwd(),
  "uploads",
  "business-logos"
);

mkdirSync(uploadDirectory, { recursive: true });

const allowedTypes: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (_req, file, callback) => {
    const extension = allowedTypes[file.mimetype];

    callback(null, `${randomUUID()}${extension}`);
  },
});

const logoUpload = multer({
  storage,

  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1,
  },

  fileFilter: (_req, file, callback) => {
    if (!allowedTypes[file.mimetype]) {
      callback(
        new Error("Only PNG, JPG and WebP logos are allowed.")
      );
      return;
    }

    callback(null, true);
  },
});

export default logoUpload;
