-- CreateTable
CREATE TABLE `sell_mobile_brands` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `normalized_key` VARCHAR(100) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sell_mobile_brands_normalized_key_key`(`normalized_key`),
    INDEX `sell_mobile_brands_is_active_name_idx`(`is_active`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_models` (
    `id` VARCHAR(191) NOT NULL,
    `brand_id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `normalized_key` VARCHAR(150) NOT NULL,
    `launch_date` DATE NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sell_mobile_models_brand_id_is_active_name_idx`(`brand_id`, `is_active`, `name`),
    UNIQUE INDEX `sell_mobile_models_brand_id_normalized_key_key`(`brand_id`, `normalized_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_variants` (
    `id` VARCHAR(191) NOT NULL,
    `model_id` VARCHAR(191) NOT NULL,
    `ram_gb` INTEGER NOT NULL,
    `storage_gb` INTEGER NOT NULL,
    `region_code` VARCHAR(8) NOT NULL DEFAULT 'IN',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sell_mobile_variants_model_id_is_active_ram_gb_storage_gb_idx`(`model_id`, `is_active`, `ram_gb`, `storage_gb`),
    UNIQUE INDEX `sell_mobile_variants_model_id_ram_gb_storage_gb_region_code_key`(`model_id`, `ram_gb`, `storage_gb`, `region_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_cities` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `state` VARCHAR(100) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sell_mobile_cities_code_key`(`code`),
    INDEX `sell_mobile_cities_is_active_state_name_idx`(`is_active`, `state`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_questionnaire_versions` (
    `id` VARCHAR(191) NOT NULL,
    `questionnaire_key` VARCHAR(80) NOT NULL,
    `version` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'RETIRED') NOT NULL DEFAULT 'DRAFT',
    `definition` JSON NOT NULL,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sell_mobile_questionnaire_versions_questionnaire_key_status__idx`(`questionnaire_key`, `status`, `version`),
    UNIQUE INDEX `sell_mobile_questionnaire_versions_questionnaire_key_version_key`(`questionnaire_key`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_valuation_sessions` (
    `id` VARCHAR(191) NOT NULL,
    `variant_id` VARCHAR(191) NOT NULL,
    `city_id` VARCHAR(191) NOT NULL,
    `questionnaire_version_id` VARCHAR(191) NOT NULL,
    `answers` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sell_mobile_valuation_sessions_variant_id_created_at_idx`(`variant_id`, `created_at`),
    INDEX `sell_mobile_valuation_sessions_city_id_created_at_idx`(`city_id`, `created_at`),
    INDEX `sell_mobile_valuation_sessions_questionnaire_version_id_crea_idx`(`questionnaire_version_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_quotes` (
    `id` VARCHAR(191) NOT NULL,
    `session_id` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('MANUAL_ASSESSMENT_REQUIRED', 'ESTIMATE_AVAILABLE') NOT NULL DEFAULT 'MANUAL_ASSESSMENT_REQUIRED',
    `estimated_resale_in_paise` INTEGER NULL,
    `offer_low_in_paise` INTEGER NULL,
    `offer_high_in_paise` INTEGER NULL,
    `manual_assessment_reason` VARCHAR(120) NULL,
    `calculation_version` VARCHAR(80) NOT NULL,
    `snapshot` JSON NOT NULL,
    `expires_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sell_mobile_quotes_status_created_at_idx`(`status`, `created_at`),
    INDEX `sell_mobile_quotes_expires_at_idx`(`expires_at`),
    UNIQUE INDEX `sell_mobile_quotes_session_id_revision_key`(`session_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_requests` (
    `id` VARCHAR(191) NOT NULL,
    `quote_id` VARCHAR(191) NOT NULL,
    `city_id` VARCHAR(191) NOT NULL,
    `customer_name` VARCHAR(100) NOT NULL,
    `phone_number` VARCHAR(25) NOT NULL,
    `email` VARCHAR(254) NULL,
    `consent_at` DATETIME(3) NOT NULL,
    `status` ENUM('NEW', 'IN_PROGRESS', 'INSPECTION_PENDING', 'OFFERED', 'ACCEPTED', 'DECLINED', 'PURCHASED', 'CANCELLED') NOT NULL DEFAULT 'NEW',
    `idempotency_key` VARCHAR(128) NOT NULL,
    `payload_hash` CHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sell_mobile_requests_idempotency_key_key`(`idempotency_key`),
    INDEX `sell_mobile_requests_status_created_at_idx`(`status`, `created_at`),
    INDEX `sell_mobile_requests_quote_id_idx`(`quote_id`),
    INDEX `sell_mobile_requests_city_id_created_at_idx`(`city_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sell_mobile_feature_state` (
    `key` VARCHAR(40) NOT NULL DEFAULT 'global',
    `customer_journey_enabled` BOOLEAN NOT NULL DEFAULT false,
    `numeric_valuation_enabled` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sell_mobile_models` ADD CONSTRAINT `sell_mobile_models_brand_id_fkey` FOREIGN KEY (`brand_id`) REFERENCES `sell_mobile_brands`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_variants` ADD CONSTRAINT `sell_mobile_variants_model_id_fkey` FOREIGN KEY (`model_id`) REFERENCES `sell_mobile_models`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_valuation_sessions` ADD CONSTRAINT `sell_mobile_valuation_sessions_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `sell_mobile_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_valuation_sessions` ADD CONSTRAINT `sell_mobile_valuation_sessions_city_id_fkey` FOREIGN KEY (`city_id`) REFERENCES `sell_mobile_cities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_valuation_sessions` ADD CONSTRAINT `sell_mobile_valuation_sessions_questionnaire_version_id_fkey` FOREIGN KEY (`questionnaire_version_id`) REFERENCES `sell_mobile_questionnaire_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_quotes` ADD CONSTRAINT `sell_mobile_quotes_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `sell_mobile_valuation_sessions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_requests` ADD CONSTRAINT `sell_mobile_requests_quote_id_fkey` FOREIGN KEY (`quote_id`) REFERENCES `sell_mobile_quotes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sell_mobile_requests` ADD CONSTRAINT `sell_mobile_requests_city_id_fkey` FOREIGN KEY (`city_id`) REFERENCES `sell_mobile_cities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
