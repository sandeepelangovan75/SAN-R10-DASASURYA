import { supabase, isSupabaseConfigured, sanitizeSafeUrl } from './supabaseClient';
import { supabaseDbService, UploadedDocumentRecord } from './supabaseDbService';

export const AVATAR_BUCKET = 'avatars';
export const DOCUMENTS_BUCKET = 'user-documents';

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_AVATAR_TYPES: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

export const ALLOWED_DOCUMENT_TYPES: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'text/plain': ['txt'],
  'text/markdown': ['md', 'markdown'],
  'application/json': ['json'],
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
};

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  sanitizedName?: string;
  extension?: string;
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'file';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
  const trimmed = cleaned.replace(/^\.+/, '');
  return (trimmed || 'file').slice(0, 100);
}

export function validateFile(
  file: File,
  allowedMap: Record<string, string[]>,
  maxBytes: number,
  label: string
): FileValidationResult {
  if (!file) {
    return { valid: false, error: `No ${label} selected.` };
  }
  if (file.size <= 0) {
    return { valid: false, error: `Selected ${label} is empty.` };
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return { valid: false, error: `${label} exceeds the ${mb} MB size limit.` };
  }

  const sanitizedName = sanitizeFilename(file.name);
  const ext = (sanitizedName.includes('.') ? sanitizedName.split('.').pop() || '' : '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  // Check MIME type and matching extension
  const allowedExts = allowedMap[mime];
  if (!allowedExts) {
    const allExts = Array.from(new Set(Object.values(allowedMap).flat())).join(', ');
    return {
      valid: false,
      error: `Unsupported file type. Allowed formats: ${allExts.toUpperCase()}.`,
    };
  }
  if (ext && !allowedExts.includes(ext)) {
    return {
      valid: false,
      error: `File extension ".${ext}" does not match MIME type "${mime}".`,
    };
  }

  return { valid: true, sanitizedName, extension: ext || allowedExts[0] };
}

function buildUserObjectPath(userId: string, sanitizedFilename: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return `${safeUser}/${uniquePrefix}_${sanitizedFilename}`;
}

export const supabaseStorageService = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  // --------------------------------------------------------------------------
  // AVATAR UPLOAD / UPDATE / REMOVE (public bucket 'avatars')
  // --------------------------------------------------------------------------
  async uploadAvatar(
    userId: string,
    file: File
  ): Promise<{ success: boolean; publicUrl?: string; storagePath?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Supabase Storage is not configured.' };
    }
    const validation = validateFile(file, ALLOWED_AVATAR_TYPES, AVATAR_MAX_BYTES, 'Avatar image');
    if (!validation.valid || !validation.sanitizedName) {
      return { success: false, error: validation.error };
    }

    const storagePath = buildUserObjectPath(userId, validation.sanitizedName);

    try {
      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        return { success: false, error: uploadError.message || 'Avatar upload failed.' };
      }

      const { data: urlData } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(storagePath);
      const safeUrl = sanitizeSafeUrl(urlData?.publicUrl);
      if (!safeUrl) {
        return { success: false, error: 'Could not generate a valid avatar URL.' };
      }

      await supabaseDbService.updateAvatarUrl(userId, safeUrl, storagePath);

      return { success: true, publicUrl: safeUrl, storagePath };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Avatar upload failed.' };
    }
  },

  async removeAvatar(userId: string, storagePath?: string): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured()) return { success: false, error: 'Supabase Storage is not configured.' };
    try {
      if (storagePath && storagePath.startsWith(`${userId}/`)) {
        const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([storagePath]);
        if (error) return { success: false, error: error.message };
      }
      await supabaseDbService.updateAvatarUrl(userId, '', '');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to remove avatar.' };
    }
  },

  // --------------------------------------------------------------------------
  // USER DOCUMENTS UPLOAD / LIST / SIGNED URL / UPDATE / DELETE (private bucket)
  // --------------------------------------------------------------------------
  async uploadDocument(
    userId: string,
    file: File,
    title?: string
  ): Promise<{ success: boolean; record?: UploadedDocumentRecord; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Supabase Storage is not configured.' };
    }
    const validation = validateFile(file, ALLOWED_DOCUMENT_TYPES, DOCUMENT_MAX_BYTES, 'Document');
    if (!validation.valid || !validation.sanitizedName) {
      return { success: false, error: validation.error };
    }

    const storagePath = buildUserObjectPath(userId, validation.sanitizedName);
    const cleanTitle = (title?.trim() || validation.sanitizedName).slice(0, 140);

    try {
      const { error: uploadError } = await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .upload(storagePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        return { success: false, error: uploadError.message || 'Document upload failed.' };
      }

      const { record, error: dbError } = await supabaseDbService.insertDocumentRecord({
        userId,
        title: cleanTitle,
        filename: validation.sanitizedName,
        bucketId: DOCUMENTS_BUCKET,
        storagePath,
        mimeType: file.type,
        fileSize: file.size,
      });

      if (!record) {
        // Roll back storage object if metadata insert fails
        await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]).catch(() => {});
        return { success: false, error: dbError || 'Failed to save document metadata.' };
      }

      return { success: true, record };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Document upload failed.' };
    }
  },

  async listUserDocuments(userId: string): Promise<UploadedDocumentRecord[]> {
    return supabaseDbService.getUploadedDocuments(userId);
  },

  async getDocumentSignedUrl(
    storagePath: string,
    expiresInSeconds: number = 300
  ): Promise<{ url?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { error: 'Supabase Storage is not configured.' };
    }
    try {
      const { data, error } = await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .createSignedUrl(storagePath, expiresInSeconds);

      if (error || !data?.signedUrl) {
        return { error: error?.message || 'Unable to generate download link.' };
      }
      const safe = sanitizeSafeUrl(data.signedUrl);
      if (!safe) return { error: 'Invalid signed URL returned.' };
      return { url: safe };
    } catch (err: any) {
      return { error: err?.message || 'Unable to generate download link.' };
    }
  },

  async replaceDocumentFile(
    userId: string,
    docId: string,
    oldStoragePath: string,
    newFile: File
  ): Promise<{ success: boolean; newStoragePath?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Supabase Storage is not configured.' };
    }
    const validation = validateFile(newFile, ALLOWED_DOCUMENT_TYPES, DOCUMENT_MAX_BYTES, 'Document');
    if (!validation.valid || !validation.sanitizedName) {
      return { success: false, error: validation.error };
    }

    const newStoragePath = buildUserObjectPath(userId, validation.sanitizedName);

    try {
      const { error: uploadError } = await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .upload(newStoragePath, newFile, {
          contentType: newFile.type,
          upsert: false,
        });

      if (uploadError) {
        return { success: false, error: uploadError.message || 'Replacement upload failed.' };
      }

      const updated = await supabaseDbService.updateDocumentRecord(docId, {
        filename: validation.sanitizedName,
        storagePath: newStoragePath,
        mimeType: newFile.type,
        fileSize: newFile.size,
      });

      if (!updated) {
        await supabase.storage.from(DOCUMENTS_BUCKET).remove([newStoragePath]).catch(() => {});
        return { success: false, error: 'Failed to update document metadata.' };
      }

      if (oldStoragePath && oldStoragePath.startsWith(`${userId}/`)) {
        await supabase.storage.from(DOCUMENTS_BUCKET).remove([oldStoragePath]).catch(() => {});
      }

      return { success: true, newStoragePath };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to replace document.' };
    }
  },

  async deleteDocument(
    userId: string,
    docId: string,
    storagePath: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Supabase Storage is not configured.' };
    }
    try {
      if (storagePath && storagePath.startsWith(`${userId}/`)) {
        const { error: removeError } = await supabase.storage
          .from(DOCUMENTS_BUCKET)
          .remove([storagePath]);
        if (removeError) {
          return { success: false, error: removeError.message };
        }
      }
      const deletedMeta = await supabaseDbService.deleteDocumentRecord(docId);
      if (!deletedMeta) {
        return { success: false, error: 'File removed, but failed to delete database record.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete document.' };
    }
  },

  // Clean up all user files during account deletion
  async deleteAllUserFiles(userId: string): Promise<void> {
    if (!this.isConfigured() || !userId) return;
    for (const bucket of [AVATAR_BUCKET, DOCUMENTS_BUCKET]) {
      try {
        const { data: files } = await supabase.storage.from(bucket).list(userId);
        if (files && files.length > 0) {
          const paths = files.map((f) => `${userId}/${f.name}`);
          await supabase.storage.from(bucket).remove(paths);
        }
      } catch {
        // Ignore non-existent bucket errors gracefully
      }
    }
  },
};
