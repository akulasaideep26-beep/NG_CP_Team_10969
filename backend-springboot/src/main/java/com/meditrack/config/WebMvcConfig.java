package com.meditrack.config;

import com.meditrack.service.UploadStorageService;
import java.nio.file.Path;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private final UploadStorageService storageService;

    public WebMvcConfig(UploadStorageService storageService) {
        this.storageService = storageService;
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addViewController("/").setViewName("forward:/landing.html");
        registry.addViewController("/login.html").setViewName("forward:/index.html");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        Path backendDir = storageService.getBackendDir();
        Path nodeModules = backendDir.resolve("node_modules");

        registry.addResourceHandler("/vendor/chartjs/**")
                .addResourceLocations(toFileUri(nodeModules.resolve("chart.js").resolve("dist")));

        registry.addResourceHandler("/vendor/lucide/**")
                .addResourceLocations(toFileUri(nodeModules.resolve("lucide").resolve("dist").resolve("umd")));

        registry.addResourceHandler("/vendor/tesseract/**")
                .addResourceLocations(toFileUri(nodeModules.resolve("tesseract.js").resolve("dist")));

        registry.addResourceHandler("/uploads/medicines/**")
                .addResourceLocations(toFileUri(storageService.getMedicineUploadDir()));

        registry.addResourceHandler("/uploads/avatars/**")
                .addResourceLocations(toFileUri(storageService.getAvatarUploadDir()));

        registry.addResourceHandler("/**")
                .addResourceLocations(toFileUri(storageService.getFrontendDir()));
    }

    private String toFileUri(Path dir) {
        String uri = dir.toUri().toString();
        return uri.endsWith("/") ? uri : uri + "/";
    }
}
