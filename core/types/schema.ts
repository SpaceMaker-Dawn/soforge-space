// 业务与身份接口的请求/响应结构。
// 2026-11-03 从当时的接口快照一次性固化；此后由前端与后端同批手写维护。
export interface components {
  schemas: {
        AccountSnapshot: {
            accountId: string;
            avatarUrl: string;
            /** Format: int64 */
            createdAt: number;
            /** Format: int64 */
            deletedAt: number | null;
            department: string;
            nickname: string;
            email: string;
            emailVerified: boolean;
            /** Format: int64 */
            identityUpdatedAt: number;
            role: string;
            status: string;
            /** Format: int64 */
            version: number;
        };
        AchievementResponse: {
            description: string;
            icon: string;
            id: string;
            /** Format: int64 */
            progress: number;
            /** Format: int64 */
            stars: number;
            status: string;
            /** Format: int64 */
            target: number;
            title: string;
        };
        AdminTicketTypeCreateInputBody: {
            code: string;
            /** Format: int64 */
            durationDays: number;
            enabled?: boolean;
            /** @enum {string} */
            kind: "register" | "xp" | "vip" | "svip" | "asset";
            name: string;
            remark?: string;
            /** Format: int64 */
            sort: number;
            /** @enum {string} */
            vipLevel?: "" | "none" | "vip" | "svip";
            /** Format: int64 */
            xpReward: number;
        };
        AdminTicketTypeUpdateInputBody: {
            /** Format: int64 */
            durationDays: number;
            enabled?: boolean;
            /** @enum {string} */
            kind: "register" | "xp" | "vip" | "svip" | "asset";
            name: string;
            remark?: string;
            /** Format: int64 */
            sort: number;
            /** @enum {string} */
            vipLevel?: "" | "none" | "vip" | "svip";
            /** Format: int64 */
            xpReward: number;
        };
        AdminDictCreateInputBody: {
            code: string;
            enabled?: boolean;
            label: string;
            remark?: string;
            /** Format: int64 */
            sort?: number;
            type: string;
            unit?: string;
        };
        AdminDictUpdateInputBody: {
            enabled?: boolean;
            label: string;
            remark?: string;
            /** Format: int64 */
            sort?: number;
            unit?: string;
        };
        AdminInquiryUpdateInputBody: {
            note: string;
            status: string;
        };
        AdminTicketCreateInputBody: {
            /** Format: int64 */
            count: number;
            note?: string;
            orderNo?: string;
            platform?: string;
            type?: string;
        };
        AdminRealnamePageResponse: {
            list: components["schemas"]["UserRealnameResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        AdminRealnameReviewInputBody: {
            approve: boolean;
            reason?: string;
        };
        AdminReportPage: {
            list: components["schemas"]["AdminReportResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        AdminReportResponse: {
            /** Format: int64 */
            createdAt: number;
            detail: string;
            id: string;
            reason: string;
            reporterId: string;
            status: string;
            targetId: string;
            targetType: string;
        };
        AssetAuthorResponse: {
            id: string;
            name: string;
        };
        AssetDetailResponse: {
            archiveCode: string;
            assetType: string;
            attributes: {
                [key: string]: unknown;
            };
            author: components["schemas"]["AssetAuthorResponse"];
            baseModel: components["schemas"]["WebsiteCodeNameResponse"];
            category: components["schemas"]["WebsiteCodeNameResponse"];
            /** Format: int64 */
            createdAt: number;
            curated: boolean;
            description: string;
            designNote: string;
            /** Format: int64 */
            displayNo: number;
            /** Format: int64 */
            downloads: number;
            /** Format: int64 */
            favorites: number;
            /** Format: int64 */
            featuredRank: number;
            /** Format: int64 */
            fileCount: number;
            files: components["schemas"]["WebsiteFileResponse"][] | null;
            format: string;
            hasWorkflow: boolean;
            /** Format: int64 */
            height: number;
            id: string;
            license: components["schemas"]["WebsiteCodeNameResponse"];
            name: string;
            nameEn: string;
            palette: components["schemas"]["WebsitePaletteResponse"][] | null;
            /** Format: int64 */
            promptCount: number;
            prompts: components["schemas"]["WebsitePromptResponse"][] | null;
            /** Format: int64 */
            publishedAt: number;
            relations: components["schemas"]["AssetRelationResponse"][] | null;
            /** Format: int64 */
            renderedAt: number;
            /** Format: int64 */
            sizeBytes: number;
            slug: string;
            sourceId: string;
            sourceTable: string;
            specs: components["schemas"]["WebsiteSpecResponse"][] | null;
            status: string;
            style: components["schemas"]["WebsiteCodeNameResponse"];
            tagline: string;
            tags: string[] | null;
            thumbnailUrl: string;
            /** Format: int64 */
            updatedAt: number;
            version: string;
            /** Format: int64 */
            views: number;
            /** Format: int64 */
            width: number;
            workflow?: components["schemas"]["WebsiteWorkflowResponse"];
        };
        AssetFacetResponse: {
            name: string;
            /** Format: int64 */
            total: number;
            value: string;
        };
        AssetListItemResponse: {
            accessTier: string;
            archiveCode: string;
            assetType: string;
            attributes: {
                [key: string]: unknown;
            };
            author: components["schemas"]["AssetAuthorResponse"];
            baseModel: components["schemas"]["WebsiteCodeNameResponse"];
            category: components["schemas"]["WebsiteCodeNameResponse"];
            /** Format: int64 */
            createdAt: number;
            curated: boolean;
            /** Format: int64 */
            displayNo: number;
            /** Format: int64 */
            downloads: number;
            /** Format: int64 */
            favorites: number;
            /** Format: int64 */
            featuredRank: number;
            /** Format: int64 */
            fileCount: number;
            format: string;
            hasWorkflow: boolean;
            /** Format: int64 */
            height: number;
            id: string;
            license: components["schemas"]["WebsiteCodeNameResponse"];
            name: string;
            nameEn: string;
            /** Format: int64 */
            promptCount: number;
            /** Format: int64 */
            publishedAt: number;
            /** Format: int64 */
            sizeBytes: number;
            slug: string;
            sourceId: string;
            sourceTable: string;
            status: string;
            style: components["schemas"]["WebsiteCodeNameResponse"];
            tags: string[] | null;
            thumbnailUrl: string;
            /** Format: int64 */
            updatedAt: number;
            version: string;
            /** Format: int64 */
            views: number;
            /** Format: int64 */
            width: number;
        };
        AssetListResponse: {
            list: components["schemas"]["AssetListItemResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        AssetRelationResponse: {
            id: string;
            relatedAssetId: string;
            relatedName: string;
            relatedSlug: string;
            relatedStatus: string;
            relatedType: string;
            relationType: string;
            /** Format: int64 */
            sortOrder: number;
        };
        AssetStatsResponse: {
            byAttribute: components["schemas"]["AssetFacetResponse"][] | null;
            byCategory: components["schemas"]["AssetFacetResponse"][] | null;
            byFormat: components["schemas"]["AssetFacetResponse"][] | null;
            byStatus: components["schemas"]["AssetFacetResponse"][] | null;
            byType: components["schemas"]["AssetFacetResponse"][] | null;
            /** Format: int64 */
            total: number;
        };
        BlockInputBody: {
            userId: string;
        };
        BlockListResponse: {
            items: components["schemas"]["BlockedUserResponse"][] | null;
        };
        BlockedUserResponse: {
            /** Format: int64 */
            blockedAt: number;
            nickname: string;
            userId: string;
        };
        ChunkCompleteInputBody: {
            uploadId: string;
        };
        ChunkInitInputBody: {
            /** @enum {string} */
            bucket: "models" | "textures" | "animations" | "sounds" | "characters" | "thumbnails" | "previews" | "avatars";
            /** Format: int64 */
            chunkSize: number;
            fileName: string;
            /** Format: int64 */
            fileSize: number;
        };
        CommitInputBody: {
            accountId: string;
            reservationId: string;
        };
        ConfigUpdateInputBody: {
            values: {
                [key: string]: string;
            };
        };
        ContactSubmitInputBody: {
            email: string;
            message: string;
            name: string;
            topic: string;
            website?: string;
        };
        TicketTypeListResponse: {
            list: components["schemas"]["TicketTypeResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        TicketTypeOptionResponse: {
            code: string;
            /** Format: int64 */
            durationDays: number;
            kind: string;
            name: string;
            vipLevel: string;
            /** Format: int64 */
            xpReward: number;
        };
        TicketTypeResponse: {
            builtin: boolean;
            code: string;
            /** Format: int64 */
            createdAt: number;
            /** Format: int64 */
            durationDays: number;
            enabled: boolean;
            id: string;
            kind: string;
            name: string;
            remark: string;
            /** Format: int64 */
            sort: number;
            /** Format: int64 */
            updatedAt: number;
            vipLevel: string;
            /** Format: int64 */
            xpReward: number;
        };
        CreateCommentInputBody: {
            content: string;
            parentId?: string;
        };
        DashboardActivityResponse: {
            action: string;
            /** Format: int64 */
            createdAt: number;
            id: string;
            target: string;
            targetId: string;
            targetType: string;
            userId: string;
            userName: string;
        };
        DashboardAssetItemResponse: {
            category: string;
            /** Format: int64 */
            createdAt: number;
            format: string;
            id: string;
            name: string;
            nameEn: string;
            size: string;
            spec: string;
            status: string;
            thumbnailUrl: string;
            type: string;
            /** Format: int64 */
            updatedAt: number;
            uploaderId: string;
            uploaderName: string;
        };
        DashboardAssetsResponse: {
            list: components["schemas"]["DashboardAssetItemResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        DashboardKPIResponse: {
            /** Format: int64 */
            approvedAssets: number;
            /** Format: int64 */
            pendingReviews: number;
            /** Format: int64 */
            totalAnimations: number;
            /** Format: int64 */
            totalArtworks: number;
            /** Format: int64 */
            totalCharacters: number;
            /** Format: int64 */
            totalDownloads: number;
            /** Format: int64 */
            totalModels: number;
            /** Format: int64 */
            totalSounds: number;
            /** Format: int64 */
            totalTextures: number;
            /** Format: int64 */
            totalUploads: number;
            /** Format: int64 */
            totalUsers: number;
        };
        DownloadPage: {
            list: components["schemas"]["DownloadRecordResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        DownloadRecordInputBody: {
            assetId: string;
            assetName: string;
            assetType: string;
        };
        DownloadRecordResponse: {
            assetId: string;
            assetName: string;
            assetType: string;
            /** Format: int64 */
            downloadedAt: number;
            id: string;
            userId: string;
            userName: string;
        };
        Envelope: {
            /** Format: int64 */
            code: number;
            data?: unknown;
            message: string;
        };
        ErrorDetail: {
            /** @description Where the error occurred, e.g. 'body.items[3].tags' or 'path.thing-id' */
            location?: string;
            /** @description Error message text */
            message?: string;
            /** @description The value at the given location */
            value?: unknown;
        };
        ErrorModel: {
            /**
             * @description A human-readable explanation specific to this occurrence of the problem.
             * @example Property foo is required but is missing.
             */
            detail?: string;
            /** @description Optional list of individual error details */
            errors?: components["schemas"]["ErrorDetail"][] | null;
            /**
             * Format: uri
             * @description A URI reference that identifies the specific occurrence of the problem.
             * @example https://example.com/error-log/abc123
             */
            instance?: string;
            /**
             * Format: int64
             * @description HTTP status code
             * @example 400
             */
            status?: number;
            /**
             * @description A short, human-readable summary of the problem type. This value should not change between occurrences of the error.
             * @example Bad Request
             */
            title?: string;
            /**
             * Format: uri
             * @description A URI reference to human-readable documentation for the error.
             * @default about:blank
             * @example https://example.com/errors/example
             */
            type: string;
        };
        TicketListResponse: {
            list: components["schemas"]["TicketResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            stats: components["schemas"]["TicketStats"];
            /** Format: int64 */
            total: number;
        };
        TicketResponse: {
            assetId: string;
            assetName: string;
            code: string;
            /** Format: int64 */
            createdAt: number;
            createdBy: string;
            createdByName: string;
            /** 到期时间（UTC 毫秒），0 = 永久（1037） */
            /** Format: int64 */
            expiresAt: number;
            id: string;
            kind: string;
            /** 核销次数上限，1 = 单次（1037） */
            maxUses: number;
            note: string;
            orderNo: string;
            platform: string;
            platformName: string;
            /** 未使用 unused / 部分核销 partial / 已用完 used / 已过期 expired（过期优先） */
            status: string;
            type: string;
            typeName: string;
            lastRedeemedBy: string;
            /** Format: int64 */
            lastRedeemedAt: number;
            lastRedeemedDevice: string;
            lastRedeemedIp: string;
            lastRedeemedLocation: string;
            /** 已核销次数（1037） */
            usedCount: number;
        };
        TicketStats: {
            /** Format: int64 */
            total: number;
            /** Format: int64 */
            unused: number;
            /** Format: int64 */
            used: number;
        };
        KeysStruct: {
            auth: string;
            p256dh: string;
        };
        LandingFeatureItemResponse: {
            description: string;
            icon: string;
            id: string;
            link?: string;
            title: string;
        };
        LandingFeaturesResponse: {
            items: components["schemas"]["LandingFeatureItemResponse"][] | null;
        };
        LandingStatsResponse: {
            byType: {
                [key: string]: number;
            };
            /** Format: int64 */
            totalAssets: number;
            /** Format: int64 */
            totalCreators: number;
            /** Format: int64 */
            totalFormats: number;
        };
        NotificationBatchDeleteInputBody: {
            ids: string[] | null;
        };
        NotificationPage: {
            list: components["schemas"]["NotificationResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        NotificationResponse: {
            category: string;
            /** Format: int64 */
            createdAt: number;
            id: string;
            message: string;
            read: boolean;
            relatedId?: string;
            relatedType?: string;
            title: string;
            type: string;
            userId?: string;
        };
        PromptCreateInputBody: {
            assetId: string;
            /** @enum {string} */
            assetType: "model" | "texture" | "animation" | "sound" | "character";
            prompt: string;
            version?: string;
        };
        PromptPage: {
            list: components["schemas"]["PromptResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        PromptResponse: {
            assetId: string;
            assetType: string;
            /** Format: int64 */
            createdAt: number;
            id: string;
            prompt: string;
            /** Format: int64 */
            updatedAt: number;
            version: string;
        };
        PromptUpdateInputBody: {
            prompt?: string;
            version?: string;
        };
        PublishInputBody: {
            content: string;
            images?: string[] | null;
        };
        PushSubscribeInputBody: {
            endpoint: string;
            keys: components["schemas"]["KeysStruct"];
            userAgent?: string;
        };
        PushSubscriptionResponse: {
            endpoint: string;
            id: string;
        };
        PushUnsubscribeInputBody: {
            endpoint: string;
        };
        PushVapidResponse: {
            enabled: boolean;
            publicKey: string;
        };
        RedeemInputBody: {
            code: string;
        };
        ReleaseInputBody: {
            reason?: string;
            reservationId: string;
        };
        ReportInputBody: {
            detail?: string;
            /** @enum {string} */
            reason: "spam" | "abuse" | "illegal" | "other";
            targetId: string;
            /** @enum {string} */
            targetType: "comment" | "asset";
        };
        ReportResponse: {
            id: string;
        };
        ReserveInputBody: {
            accountEmail: string;
            reservationId: string;
            /** Format: int64 */
            ttlSeconds?: number;
        };
        ReviewCreateInputBody: {
            assetId: string;
            assetName: string;
            /** @enum {string} */
            assetType: "art_image" | "model" | "texture" | "animation" | "sound" | "character";
            comment?: string;
            /** @enum {string} */
            result: "approved" | "rejected" | "changes_requested";
        };
        ReviewPage: {
            list: components["schemas"]["ReviewRecordResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        ReviewRecordResponse: {
            assetId: string;
            assetName: string;
            assetType: string;
            comment: string;
            id: string;
            result: string;
            /** Format: int64 */
            reviewedAt: number;
            reviewerId: string;
            reviewerName: string;
        };
        SubscribeInputBody: {
            email: string;
            website?: string;
        };
        SysDictEntryListResponse: {
            list: components["schemas"]["SysDictEntryResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
            types: string[] | null;
        };
        SysDictEntryResponse: {
            builtin: boolean;
            code: string;
            /** Format: int64 */
            createdAt: number;
            enabled: boolean;
            id: string;
            label: string;
            remark: string;
            /** Format: int64 */
            sort: number;
            type: string;
            unit: string;
            /** Format: int64 */
            updatedAt: number;
        };
        SysDictOptionResponse: {
            code: string;
            label: string;
            unit: string;
        };
        AuthTicketResponse: {
            /** Format: int64 */
            expiresIn: number;
            authTicket: string;
        };
        UserFavoritePageResponse: {
            list: components["schemas"]["WebsiteWorkCardResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        UserFollowingItemResponse: {
            avatarUrl: string;
            /** Format: int64 */
            followers: number;
            id: string;
            level: string;
            name: string;
        };
        UserFollowingPageResponse: {
            list: components["schemas"]["UserFollowingItemResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        UserHistoryItemResponse: {
            /** Format: int64 */
            lastViewedAt: number;
            /** Format: int64 */
            viewCount: number;
            work: components["schemas"]["WebsiteWorkCardResponse"];
        };
        UserHistoryPageResponse: {
            list: components["schemas"]["UserHistoryItemResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        UserNotificationSettingsInputBody: {
            achievement: boolean;
            assetReview: boolean;
            securityAlert: boolean;
            systemUpdate: boolean;
            teamActivity: boolean;
        };
        UserNotificationSettingsResponse: {
            achievement: boolean;
            assetReview: boolean;
            securityAlert: boolean;
            systemUpdate: boolean;
            teamActivity: boolean;
        };
        UserProfileInputBody: {
            department?: string;
            nickname?: string;
        };
        UserProfileResponse: {
            avatarUrl: string;
            /** Format: int64 */
            createdAt: number;
            department: string;
            nickname: string;
            email: string;
            emailVerified: boolean;
            id: string;
            /** Format: int64 */
            joinDate: number;
            level: string;
            levelCode: string;
            nextLevel: string;
            role: string;
            /** Format: int64 */
            vipExpireAt: number;
            vipLevel: string;
            /** Format: int64 */
            xp: number;
            /** Format: int64 */
            xpInTier: number;
            /** Format: int64 */
            xpMax: number;
            /** Format: int64 */
            xpToNext: number;
        };
        UserRealnameInputBody: {
            householdAddress: string;
            idNumber: string;
            issuingAuthority?: string;
            realName: string;
            /** Format: int64 */
            validFrom?: number;
            /** Format: int64 */
            validUntil?: number;
        };
        UserRealnameResponse: {
            addressMasked: string;
            /** Format: int64 */
            createdAt: number;
            id: string;
            idNumberMasked: string;
            issuingAuthority: string;
            realName: string;
            rejectReason: string;
            /** Format: int64 */
            reviewedAt: number;
            status: string;
            /** Format: int64 */
            submittedAt: number;
            /** Format: int64 */
            validFrom: number;
            /** Format: int64 */
            validUntil: number;
        };
        UserSettingsInputBody: {
            animationsEnabled: boolean;
            gridBgEnabled: boolean;
            scanlineEnabled: boolean;
        };
        UserSettingsResponse: {
            animationsEnabled: boolean;
            gridBgEnabled: boolean;
            scanlineEnabled: boolean;
        };
        UserStatisticsResponse: {
            /** Format: int64 */
            activeDays: number;
            /** Format: int64 */
            totalDownloads: number;
            /** Format: int64 */
            totalFavorites: number;
            /** Format: int64 */
            totalFollowing: number;
            /** Format: int64 */
            totalReviews: number;
            /** Format: int64 */
            totalViews: number;
        };
        WebsiteAuthorResponse: {
            avatar: string;
            id: string;
            name: string;
        };
        WebsiteCategoryTabResponse: {
            code: string;
            name: string;
            nameEn: string;
            /** Format: int64 */
            total: number;
        };
        WebsiteCodeNameResponse: {
            code: string;
            name: string;
            nameEn: string;
        };
        WebsiteCreatorResponse: {
            avatar: string;
            bio: string;
            location: string;
            name: string;
            title: string;
            userId?: string;
            verified: boolean;
            /** Format: int64 */
            works: number;
        };
        WebsiteFileResponse: {
            alt: string;
            caption: string;
            components: string[] | null;
            description: string;
            fitMode: string;
            format: string;
            /** Format: int64 */
            height: number;
            id: string;
            isPrimary: boolean;
            mimeType: string;
            role: string;
            /** Format: int64 */
            sizeBytes: number;
            /** Format: int64 */
            sortOrder: number;
            title: string;
            url: string;
            viewLabel: string;
            /** Format: int64 */
            width: number;
        };
        WebsitePaletteResponse: {
            color: string;
            label: string;
        };
        WebsitePromptResponse: {
            label: string;
            note: string;
            text: string;
            type: string;
        };
        WebsiteSpecResponse: {
            label: string;
            value: string;
        };
        WebsiteStatsResponse: {
            /** Format: int64 */
            creators: number;
            /** Format: int64 */
            entries: number;
            /** Format: int64 */
            styles: number;
            /** Format: int64 */
            updatedAt: number;
            /** Format: int64 */
            workflows: number;
        };
        WebsiteWorkCardResponse: {
            accessTier: string;
            archiveCode: string;
            author: components["schemas"]["WebsiteAuthorResponse"];
            category: components["schemas"]["WebsiteCodeNameResponse"];
            /** Format: int64 */
            createdAt: number;
            curated: boolean;
            /** Format: int64 */
            displayNo: number;
            /** Format: int64 */
            downloads: number;
            /** Format: int64 */
            favorites: number;
            /** Format: int64 */
            featuredRank: number;
            id: string;
            name: string;
            nameEn: string;
            slug: string;
            style: components["schemas"]["WebsiteCodeNameResponse"];
            tags: string[] | null;
            thumbnailUrl: string;
            /** Format: int64 */
            updatedAt: number;
            /** Format: int64 */
            views: number;
        };
        WebsiteWorkDetailResponse: {
            accessTier: string;
            archiveCode: string;
            author: components["schemas"]["WebsiteAuthorResponse"];
            baseModel: string;
            category: components["schemas"]["WebsiteCodeNameResponse"];
            /** Format: int64 */
            createdAt: number;
            creator: components["schemas"]["WebsiteCreatorResponse"];
            curated: boolean;
            description: string;
            designNote: string;
            /** Format: int64 */
            displayNo: number;
            /** Format: int64 */
            downloads: number;
            /** Format: int64 */
            favorites: number;
            /** Format: int64 */
            featuredRank: number;
            files: components["schemas"]["WebsiteFileResponse"][] | null;
            format: string;
            /** Format: int64 */
            height: number;
            id: string;
            license: string;
            name: string;
            nameEn: string;
            palette: components["schemas"]["WebsitePaletteResponse"][] | null;
            prompts: components["schemas"]["WebsitePromptResponse"][] | null;
            related: components["schemas"]["WebsiteWorkCardResponse"][] | null;
            /** Format: int64 */
            renderedAt: number;
            /** Format: int64 */
            sizeBytes: number;
            slug: string;
            specs: components["schemas"]["WebsiteSpecResponse"][] | null;
            style: components["schemas"]["WebsiteCodeNameResponse"];
            tagline: string;
            tags: string[] | null;
            thumbnailUrl: string;
            /** Format: int64 */
            updatedAt: number;
            version: string;
            /** Format: int64 */
            views: number;
            /** Format: int64 */
            width: number;
            workflow?: components["schemas"]["WebsiteWorkflowResponse"];
        };
        WebsiteWorkListResponse: {
            list: components["schemas"]["WebsiteWorkCardResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            stats: components["schemas"]["WebsiteStatsResponse"];
            styles: components["schemas"]["WebsiteCodeNameResponse"][] | null;
            tabs: components["schemas"]["WebsiteCategoryTabResponse"][] | null;
            /** Format: int64 */
            total: number;
        };
        WebsiteWorkflowResponse: {
            allowCommercial: boolean;
            baseModel: string;
            /** Format: double */
            cfg: number;
            contents: string[] | null;
            /** Format: int64 */
            createdAt: number;
            /** Format: int64 */
            downloadCount: number;
            fileName: string;
            /** Format: int64 */
            fileSizeBytes: number;
            fileType: string;
            fileUrl?: string;
            license: string;
            licenseUrl: string;
            loras: string[] | null;
            name: string;
            nodes: string[] | null;
            requireAttribution: boolean;
            sampler: string;
            scheduler: string;
            /** Format: int64 */
            seed: number;
            /** Format: int64 */
            steps: number;
            /** Format: int64 */
            updatedAt: number;
            version: string;
        };
        WorkCommentAuthorResponse: {
            avatar: string;
            id: string;
            name: string;
        };
        WorkCommentListResponse: {
            /** Format: int64 */
            commentCount: number;
            list: components["schemas"]["WorkCommentResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        WorkCommentResponse: {
            assetId: string;
            author: components["schemas"]["WorkCommentAuthorResponse"];
            content: string;
            /** Format: int64 */
            createdAt: number;
            deleted: boolean;
            id: string;
            /** Format: int64 */
            likeCount: number;
            parentId?: string;
            replies?: components["schemas"]["WorkCommentResponse"][] | null;
            /** Format: int64 */
            replyCount: number;
            /** Format: int64 */
            updatedAt: number;
            userId: string;
        };
        XpEventPageResponse: {
            list: components["schemas"]["XpEventResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        XpEventResponse: {
            /** Format: int64 */
            createdAt: number;
            eventType: string;
            id: string;
            refId: string;
            refType: string;
            /** Format: int64 */
            xp: number;
        };
        AccessKeyInputBody: {
            accessKey: string;
            operatorId?: string;
        };
        AccessKeyInputBody1: {
            newAccessKey: string;
            oldAccessKey: string;
        };
        AdminCreateRoleInputBody: {
            code: string;
            description?: string;
            name: string;
            parentCode?: string;
        };
        AdminRoleInputBody: {
            description?: string;
            name: string;
            parentCode?: string;
        };
        AdminRolePermissionsInputBody: {
            permissions: string[] | null;
        };
        AdminUserPage: {
            list: components["schemas"]["AdminUserResponse"][] | null;
            /** Format: int64 */
            page: number;
            /** Format: int64 */
            pageSize: number;
            /** Format: int64 */
            total: number;
        };
        AdminUserResponse: {
            /** Format: int64 */
            activatedAt: number | null;
            /** Format: int64 */
            createdAt: number;
            nickname: string;
            email: string;
            emailVerified: boolean;
            /** Format: int64 */
            failedAttempts: number;
            id: string;
            /** Format: int64 */
            lastLoginAt: number | null;
            /** Format: int64 */
            lastSeenAt: number;
            mfaEnabled: boolean;
            role: string;
            status: string;
            /** Format: int64 */
            vipExpireAt: number;
            vipLevel: string;
        };
        AdminUserRoleInputBody: {
            role: string;
        };
        AdminUserStatusInputBody: {
            status: string;
        };
        AuthorizeInputBody: {
            accountId: string;
            permission: string;
        };
        CurrentUserPermissionsResponse: {
            permissions: string[] | null;
            role: string;
        };
        DeleteAccountInputBody: {
            /** @enum {string} */
            confirm: "DELETE";
        };
        EmailCodeInputBody: {
            /** Format: email */
            email: string;
            /** @enum {string} */
            scene: "login" | "register" | "reset";
        };
        ForgotPasswordInputBody: {
            /** Format: email */
            email: string;
        };
        LoginByCodeInputBody: {
            code: string;
            /** Format: email */
            email: string;
        };
        LoginInputBody: {
            /** Format: email */
            email: string;
            password: string;
            /** 长效设备标记（1057，原生 App 与桌面端）；缺省 false 保持 168 小时窗口 */
            rememberMe?: boolean;
        };
        LoginResponse: {
            avatarUrl: string;
            challengeToken?: string;
            nickname: string;
            email: string;
            enrollmentToken?: string;
            /** Format: int64 */
            expiresIn: number;
            mfaEnrollmentRequired: boolean;
            mfaRequired: boolean;
            recoveryCodes?: string[] | null;
            refreshToken: string;
            role: string;
            token: string;
            userId: string;
        };
        LoginMfaInputBody: {
            challengeToken: string;
            code: string;
        };
        LogoutInputBody: {
            refreshToken?: string;
        };
        MFAEnableResponse: {
            recoveryCodes: string[] | null;
        };
        MFASetupResponse: {
            otpauthUri: string;
            secret: string;
        };
        MfaCodeInputBody: {
            code: string;
        };
        MfaEnrollCompleteInputBody: {
            code: string;
            enrollmentToken: string;
        };
        MfaEnrollTokenInputBody: {
            enrollmentToken: string;
        };
        PermissionAPIResponse: {
            method: string;
            path: string;
        };
        PermissionResponse: {
            apis: components["schemas"]["PermissionAPIResponse"][] | null;
            builtin: boolean;
            code: string;
            /** Format: int64 */
            createdAt: number;
            description: string;
            module: string;
            name: string;
            /** Format: int64 */
            sort: number;
            type: string;
            /** Format: int64 */
            updatedAt: number;
        };
        PolicyInputBody: {
            requireMfa: string;
        };
        ProfileInputBody: {
            avatarUrl?: string;
            department?: string;
            nickname?: string;
        };
        QrcodeCodeInputBody: {
            code: string;
        };
        QrcodeIssueInputBody: {
            deviceHint?: string;
            /** @enum {string} */
            scene?: "web_login";
        };
        RefreshTokenInputBody: {
            refreshToken: string;
            /** 长效设备标记（1057）；续期时保持或升级长效会话，缺省 false 不变 */
            rememberMe?: boolean;
        };
        RegisterInputBody: {
            /** Format: int64 */
            age?: number;
            nickname: string;
            /** Format: email */
            email: string;
            emailCode?: string;
            ticketCode?: string;
            password: string;
        };
        RegistrationPolicyResponse: {
            /** @enum {string} */
            mode: "closed" | "invite" | "open";
        };
        ResetPasswordInputBody: {
            /** Format: email */
            email: string;
            newPassword: string;
            token: string;
        };
        RolePermissionsResponse: {
            permissions: string[] | null;
            role: string;
        };
        RoleResponse: {
            builtin: boolean;
            code: string;
            /** Format: int64 */
            createdAt: number;
            description: string;
            name: string;
            parentCode: string;
            /** Format: int64 */
            permissionCount: number;
            /** Format: int64 */
            updatedAt: number;
            /** Format: int64 */
            userCount: number;
        };
        SecurityInputBody: {
            /** Format: int64 */
            sessionTimeout?: number;
        };
        SecurityPolicyResponse: {
            requireMfa: string;
            registrationMode: string;
        };
        UserSecurityResponse: {
            accessKeySet: boolean;
            /** Format: int64 */
            recoveryCodesLeft: number;
            /** Format: int64 */
            sessionTimeout: number;
            mfaEnabled: boolean;
        };
        VerifyEmailInputBody: {
            /** Format: email */
            email: string;
            token: string;
        };
        VerifyEmailResendInputBody: {
            /** Format: email */
            email: string;
        };
        PurchaseChannelInputBody: {
            platform: string;
            name: string;
            url: string;
            qrcodeUrl?: string;
            /** Format: int64 */
            sort?: number;
            enabled?: boolean;
        };
        PurchaseChannelResponse: {
            id: string;
            platform: string;
            name: string;
            url: string;
            qrcodeUrl: string;
            /** Format: int64 */
            sort: number;
            enabled: boolean;
            /** Format: int64 */
            createdAt: number;
            /** Format: int64 */
            updatedAt: number;
        };
        PurchaseChannelListResponse: {
            list: components["schemas"]["PurchaseChannelResponse"][];
        };
        PublicPurchaseChannelResponse: {
            id: string;
            platform: string;
            name: string;
            url: string;
            qrcodeUrl: string;
        };
        PublicPurchaseChannelListResponse: {
            list: components["schemas"]["PublicPurchaseChannelResponse"][];
        };
        ClientReleaseInputBody: {
            platform: string;
            version: string;
            downloadUrl: string;
            fileName: string;
            /** Format: int64 */
            fileSize: number;
            sha256?: string;
            requirements?: string;
            releaseNotes?: string;
        };
        AdminClientReleaseResponse: {
            id: string;
            /** @enum {string} */
            platform: "desktop" | "android";
            version: string;
            downloadUrl: string;
            fileName: string;
            /** Format: int64 */
            fileSize: number;
            sha256: string;
            requirements: string;
            releaseNotes: string;
            published: boolean;
            /** Format: int64 */
            publishedAt: number | null;
            /** Format: int64 */
            createdAt: number;
            /** Format: int64 */
            updatedAt: number;
        };
        AdminClientReleaseListResponse: {
            list: components["schemas"]["AdminClientReleaseResponse"][];
        };
        PublicClientReleaseResponse: {
            id: string;
            /** @enum {string} */
            platform: "desktop" | "android";
            version: string;
            downloadUrl: string;
            fileName: string;
            /** Format: int64 */
            fileSize: number;
            sha256: string;
            requirements: string;
            releaseNotes: string;
            /** Format: int64 */
            publishedAt: number | null;
        };
        PublicClientReleaseListResponse: {
            list: components["schemas"]["PublicClientReleaseResponse"][];
        };
    }
}
