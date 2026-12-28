import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabaseClient';

const REALTIME_TABLES = [
  'learning_progress',
  'learning_roadmaps',
  'user_notes',
  'bookmarks',
  'calendar_events',
  'daily_habits',
  'activity_history',
  'uploaded_documents',
  'chakra_sessions',
  'wellness_journal_entries',
] as const;

export type RealtimeTableName = (typeof REALTIME_TABLES)[number];

export interface RealtimeChangeCallbacks {
  onDataChange: (table: RealtimeTableName, eventType: string) => void;
  onStatusChange?: (status: string) => void;
}

let activeChannel: RealtimeChannel | null = null;
let activeUserId: string | null = null;

export const supabaseRealtimeService = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  subscribeToUserUpdates(userId: string, callbacks: RealtimeChangeCallbacks): () => void {
    if (!this.isConfigured() || !userId) {
      return () => {};
    }

    if (activeChannel && activeUserId === userId) {
      const existingChannel = activeChannel;
      return () => {
        if (activeChannel === existingChannel) {
          this.unsubscribe();
        }
      };
    }

    this.unsubscribe();
    activeUserId = userId;

    const channel = supabase.channel(`dasasurya_user_sync_${userId}`);

    for (const table of REALTIME_TABLES) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          callbacks.onDataChange(table, payload.eventType);
        }
      );
    }

    channel.subscribe((status) => {
      callbacks.onStatusChange?.(status);
    });

    activeChannel = channel;

    return () => {
      if (activeChannel === channel) {
        this.unsubscribe();
      }
    };
  },

  unsubscribe(): void {
    if (activeChannel) {
      try {
        supabase.removeChannel(activeChannel);
      } catch {
        // Ignore cleanup errors
      }
      activeChannel = null;
      activeUserId = null;
    }
  },
};
