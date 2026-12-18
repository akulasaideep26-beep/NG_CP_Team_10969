package com.meditrack.service;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class UploadStorageService {

    private static final long MAX_AVATAR_BYTES = 5L * 1024L * 1024L;
    private static final Set<String> PRESCRIPTION_MIME_TYPES = Set.of(
            "image/jpeg", "image/png", "image/webp", "application/pdf");
    private static final Set<String> PRESCRIPTION_EXTENSIONS = Set.of(".jpg", ".jpeg", ".png", ".webp", ".pdf");

    private static final Set<String> IMAGE_MIME_TYPES = Set.of("image/jpeg", "image/png", "image/webp");
    private static final Set<String> IMAGE_EXTENSIONS = Set.of(".jpg", ".jpeg", ".png", ".webp");

    private static final SecureRandom RANDOM = new SecureRandom();

    private final Path projectRoot;
    private final Path backendDir;
    private final Path frontendDir;
    private final Path uploadDir;
    private final Path medicineUploadDir;
    private final Path avatarUploadDir;

    public UploadStorageService() throws IOException {
        Path cwd = Path.of("").toAbsolutePath().normalize();
        if (Files.isDirectory(cwd.resolve("frontend")) && Files.isDirectory(cwd.resolve("backend"))) {
            this.projectRoot = cwd;
        } else if (cwd.getParent() != null && Files.isDirectory(cwd.getParent().resolve("frontend"))) {
            this.projectRoot = cwd.getParent();
        } else {
            this.projectRoot = cwd;
        }
        this.backendDir = this.projectRoot.resolve("backend").normalize();
        this.frontendDir = this.projectRoot.resolve("frontend").normalize();
        this.uploadDir = this.backendDir.resolve("uploads").normalize();
        this.medicineUploadDir = this.uploadDir.resolve("medicines").normalize();
        this.avatarUploadDir = this.uploadDir.resolve("avatars").normalize();
        Files.createDirectories(this.uploadDir);
        Files.createDirectories(this.medicineUploadDir);
        Files.createDirectories(this.avatarUploadDir);
    }

    public Path getProjectRoot() { return projectRoot; }
    public Path getBackendDir() { return backendDir; }
    public Path getFrontendDir() { return frontendDir; }
    public Path getUploadDir() { return uploadDir; }
    public Path getMedicineUploadDir() { return medicineUploadDir; }
    public Path getAvatarUploadDir() { return avatarUploadDir; }

    public record StoredFile(Path path, String filename, String originalName, String mimeType, long size) {}

    private record DetectedImage(String format, String ext, boolean browserNative) {}

    public StoredFile storePrescriptionFile(MultipartFile file) {
        return storeFile(file, uploadDir, false);
    }

    public StoredFile storeMedicineImage(MultipartFile file) {
        return storeFile(file, medicineUploadDir, true);
    }

    /**
     * Automatically detects image format via binary magic bytes (JPG, JPEG, PNG, WEBP, GIF, BMP, TIFF, AVIF, HEIC),
     * enforces 5 MB size cap, validates image readability, and converts non-browser-native formats (BMP/TIFF) to PNG.
     */
    public StoredFile storeAvatarImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please choose an image file to upload.");
        }
        if (file.getSize() > MAX_AVATAR_BYTES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Profile image must be 5 MB or smaller.");
        }

        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "avatar";
        byte[] randomBytes = new byte[12];
        RANDOM.nextBytes(randomBytes);
        String baseName = System.currentTimeMillis() + "-" + HexFormat.of().formatHex(randomBytes);
        Path tempDest = avatarUploadDir.resolve(baseName + ".tmp").normalize();

        try {
            Files.createDirectories(avatarUploadDir);
            file.transferTo(tempDest);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to store uploaded profile image.");
        }

        DetectedImage detected = detectImageFormat(tempDest);
        if (detected == null) {
            removeFileQuietly(tempDest);
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Invalid or corrupted file. Supported formats: JPG, JPEG, PNG, WEBP, GIF, BMP, TIFF, AVIF, HEIC.");
        }

        if ("heic".equals(detected.format())) {
            removeFileQuietly(tempDest);
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "HEIC/HEIF conversion is unavailable on this JVM host. Please upload JPG, PNG, WEBP, GIF, BMP, TIFF, or AVIF.");
        }

        if (!detected.browserNative()) {
            Path pngDest = avatarUploadDir.resolve(baseName + ".png").normalize();
            try {
                BufferedImage img = ImageIO.read(tempDest.toFile());
                if (img == null) {
                    removeFileQuietly(tempDest);
                    throw new ApiException(HttpStatus.BAD_REQUEST, "The selected image file appears corrupted or unreadable.");
                }
                ImageIO.write(img, "png", pngDest.toFile());
                removeFileQuietly(tempDest);
                return new StoredFile(pngDest, pngDest.getFileName().toString(), originalName, "image/png", Files.size(pngDest));
            } catch (ApiException ae) {
                throw ae;
            } catch (IOException e) {
                removeFileQuietly(tempDest);
                removeFileQuietly(pngDest);
                throw new ApiException(HttpStatus.BAD_REQUEST, "Unable to decode or convert the uploaded image.");
            }
        }

        if (!"webp".equals(detected.format()) && !"avif".equals(detected.format())) {
            try {
                BufferedImage img = ImageIO.read(tempDest.toFile());
                if (img == null) {
                    removeFileQuietly(tempDest);
                    throw new ApiException(HttpStatus.BAD_REQUEST, "The selected image file appears corrupted or unreadable.");
                }
            } catch (ApiException ae) {
                throw ae;
            } catch (IOException e) {
                removeFileQuietly(tempDest);
                throw new ApiException(HttpStatus.BAD_REQUEST, "The selected image file appears corrupted or unreadable.");
            }
        }

        Path finalDest = avatarUploadDir.resolve(baseName + detected.ext()).normalize();
        try {
            Files.move(tempDest, finalDest);
            return new StoredFile(finalDest, finalDest.getFileName().toString(), originalName,
                    "image/" + detected.format(), file.getSize());
        } catch (IOException e) {
            removeFileQuietly(tempDest);
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to finalize profile image.");
        }
    }

    private DetectedImage detectImageFormat(Path filePath) {
        byte[] buf = new byte[32];
        try (InputStream in = Files.newInputStream(filePath)) {
            int read = in.readNBytes(buf, 0, 32);
            if (read < 4) return null;

            if ((buf[0] & 0xFF) == 0xFF && (buf[1] & 0xFF) == 0xD8 && (buf[2] & 0xFF) == 0xFF) {
                return new DetectedImage("jpeg", ".jpg", true);
            }
            if ((buf[0] & 0xFF) == 0x89 && (buf[1] & 0xFF) == 0x50
                    && (buf[2] & 0xFF) == 0x4E && (buf[3] & 0xFF) == 0x47) {
                return new DetectedImage("png", ".png", true);
            }
            if (read >= 12
                    && "RIFF".equals(new String(buf, 0, 4, StandardCharsets.US_ASCII))
                    && "WEBP".equals(new String(buf, 8, 4, StandardCharsets.US_ASCII))) {
                return new DetectedImage("webp", ".webp", true);
            }
            if (read >= 6) {
                String head6 = new String(buf, 0, 6, StandardCharsets.US_ASCII);
                if ("GIF87a".equals(head6) || "GIF89a".equals(head6)) {
                    return new DetectedImage("gif", ".gif", true);
                }
            }
            if ((buf[0] & 0xFF) == 0x42 && (buf[1] & 0xFF) == 0x4D) {
                return new DetectedImage("bmp", ".bmp", false);
            }
            if (((buf[0] & 0xFF) == 0x49 && (buf[1] & 0xFF) == 0x49 && (buf[2] & 0xFF) == 0x2A && buf[3] == 0x00)
                    || ((buf[0] & 0xFF) == 0x4D && (buf[1] & 0xFF) == 0x4D && buf[2] == 0x00 && (buf[3] & 0xFF) == 0x2A)) {
                return new DetectedImage("tiff", ".tiff", false);
            }
            if (read >= 12 && "ftyp".equals(new String(buf, 4, 4, StandardCharsets.US_ASCII))) {
                String brands = new String(buf, 8, read - 8, StandardCharsets.US_ASCII).toLowerCase(Locale.ROOT);
                if (brands.contains("avif") || brands.contains("avis")) {
                    return new DetectedImage("avif", ".avif", true);
                }
                if (brands.contains("heic") || brands.contains("heix") || brands.contains("hevc")
                        || brands.contains("mif1") || brands.contains("msf1") || brands.contains("heif")) {
                    return new DetectedImage("heic", ".heic", false);
                }
            }
            return null;
        } catch (IOException e) {
            return null;
        }
    }

    private StoredFile storeFile(MultipartFile file, Path targetDir, boolean imageOnly) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    imageOnly ? "Please capture or upload a medicine packaging photo."
                              : "Please select or capture a prescription or medicine image.");
        }

        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload.bin";
        String ext = extractExtension(originalName);
        String mime = file.getContentType() != null ? file.getContentType().toLowerCase() : "";

        if (imageOnly) {
            if (!IMAGE_MIME_TYPES.contains(mime) || !IMAGE_EXTENSIONS.contains(ext)) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Invalid image type. Please upload JPG, PNG, or WEBP medicine packaging photos.");
            }
        } else {
            if (!PRESCRIPTION_MIME_TYPES.contains(mime) || !PRESCRIPTION_EXTENSIONS.contains(ext)) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Invalid file type. Allowed formats: JPG, PNG, WEBP, PDF.");
            }
        }

        byte[] randomBytes = new byte[12];
        RANDOM.nextBytes(randomBytes);
        String uniqueName = System.currentTimeMillis() + "-" + HexFormat.of().formatHex(randomBytes) + ext;
        Path dest = targetDir.resolve(uniqueName).normalize();

        try {
            Files.createDirectories(targetDir);
            file.transferTo(dest);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to store uploaded file.");
        }

        if (!validateMagicBytes(dest, mime)) {
            removeFileQuietly(dest);
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    imageOnly ? "File content does not match a valid JPG, PNG, or WEBP image."
                              : "File content does not match an allowed image or PDF format.");
        }

        return new StoredFile(dest, uniqueName, originalName, mime, file.getSize());
    }

    public boolean validateMagicBytes(Path filePath, String mimeType) {
        byte[] buf = new byte[12];
        try (InputStream in = Files.newInputStream(filePath)) {
            int read = in.readNBytes(buf, 0, 12);
            if (read < 4) return false;

            if ("image/jpeg".equals(mimeType)) {
                return (buf[0] & 0xFF) == 0xFF && (buf[1] & 0xFF) == 0xD8 && (buf[2] & 0xFF) == 0xFF;
            }
            if ("image/png".equals(mimeType)) {
                return (buf[0] & 0xFF) == 0x89 && (buf[1] & 0xFF) == 0x50
                        && (buf[2] & 0xFF) == 0x4E && (buf[3] & 0xFF) == 0x47;
            }
            if ("image/webp".equals(mimeType)) {
                return read >= 12
                        && "RIFF".equals(new String(buf, 0, 4, StandardCharsets.US_ASCII))
                        && "WEBP".equals(new String(buf, 8, 4, StandardCharsets.US_ASCII));
            }
            if ("application/pdf".equals(mimeType)) {
                return "%PDF".equals(new String(buf, 0, 4, StandardCharsets.US_ASCII));
            }
            return false;
        } catch (IOException e) {
            return false;
        }
    }

    public void removeFileQuietly(Path filePath) {
        if (filePath == null) return;
        try {
            Files.deleteIfExists(filePath);
        } catch (IOException ignored) {}
    }

    private String extractExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        if (idx < 0 || idx == filename.length() - 1) return "";
        return filename.substring(idx).toLowerCase();
    }
}
