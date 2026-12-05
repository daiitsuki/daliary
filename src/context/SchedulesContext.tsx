import React, { createContext, useContext } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useCouple } from "../hooks";
import { CATEGORY_CONFIG } from '../components/calendar/constants';
import type { RecurrenceType, RecurrenceScope } from '../utils/recurrenceUtils';

export type { RecurrenceType, RecurrenceScope };

export interface Schedule {
  id: string;
  created_at: string;
  couple_id: string;
  writer_id: string;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  color: string;
  category: 'me' | 'partner' | 'couple';
  recurrence_type?: RecurrenceType | null;
  recurrence_interval?: number;
  recurrence_days_of_week?: number[] | null;
  recurrence_end_date?: string | null;
  excluded_dates?: string[];
  parent_schedule_id?: string | null;
  original_date?: string | null;
  // Client-side expansion metadata
  masterId?: string;
  occurrenceDate?: string;
  masterStartDate?: string;
  masterEndDate?: string;
  occurrenceCountInMonth?: number;
  isSearchResult?: boolean;
}

export type ScheduleInput = {
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  color: string;
  category: 'me' | 'partner' | 'couple';
  recurrence_type?: RecurrenceType | null;
  recurrence_interval?: number;
  recurrence_days_of_week?: number[] | null;
  recurrence_end_date?: string | null;
};

export interface UpdateRecurringParams {
  masterId: string;
  occurrenceDate: string;
  scope: RecurrenceScope;
  updates: ScheduleInput;
}

export interface DeleteRecurringParams {
  masterId: string;
  occurrenceDate: string;
  scope: RecurrenceScope;
}

interface SchedulesContextType {
  schedules: Schedule[];
  loading: boolean;
  addSchedule: (schedule: ScheduleInput) => Promise<void>;
  updateSchedule: (id: string, updates: Partial<Schedule>) => Promise<void>;
  deleteSchedule: (id: string) => Promise<void>;
  updateRecurringSchedule: (params: UpdateRecurringParams) => Promise<void>;
  deleteRecurringSchedule: (params: DeleteRecurringParams) => Promise<void>;
  refresh: () => Promise<void>;
}

const SchedulesContext = createContext<SchedulesContextType | undefined>(undefined);

const normalizeRecurrencePayload = (input: Partial<ScheduleInput>) => {
  const recurrenceType = input.recurrence_type ?? null;
  if (!recurrenceType) {
    return {
      recurrence_type: null,
      recurrence_interval: 1,
      recurrence_days_of_week: null,
      recurrence_end_date: null,
    };
  }

  return {
    recurrence_type: recurrenceType,
    recurrence_interval: Math.max(1, input.recurrence_interval ?? 1),
    recurrence_days_of_week:
      recurrenceType === 'weekly' && input.recurrence_days_of_week?.length
        ? Array.from(new Set(input.recurrence_days_of_week)).sort((a, b) => a - b)
        : null,
    recurrence_end_date: input.recurrence_end_date || null,
  };
};

export const SchedulesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { couple, profile, loading: coupleLoading } = useCouple();
  const queryClient = useQueryClient();

  const invalidateScheduleQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['schedules', couple?.id] });
    queryClient.invalidateQueries({ queryKey: ['today_schedules', couple?.id] });
  };

  const { data: rawSchedules = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['schedules', couple?.id],
    queryFn: async () => {
      if (!couple?.id || !profile?.id) return [];
      
      const { data, error } = await supabase
        .from('schedules')
        .select(
          'id, created_at, couple_id, writer_id, title, description, start_date, end_date, color, category, recurrence_type, recurrence_interval, recurrence_days_of_week, recurrence_end_date, excluded_dates, parent_schedule_id, original_date'
        )
        .eq('couple_id', couple.id)
        .order('start_date', { ascending: true });

      if (error) throw error;
      return data;
    },
    enabled: !!couple?.id && !!profile?.id && !coupleLoading,
    staleTime: 1000 * 60,
    refetchOnWindowFocus: true,
  });

  const schedules = (rawSchedules || []).map((schedule: any) => {
    if (schedule.category === 'couple') return schedule;

    const isWriter = schedule.writer_id === profile?.id;
    let effectiveCategory = schedule.category;

    if (!isWriter) {
      effectiveCategory = schedule.category === 'me' ? 'partner' : 'me';
    }

    return {
      ...schedule,
      category: effectiveCategory,
      color: CATEGORY_CONFIG[effectiveCategory as keyof typeof CATEGORY_CONFIG].color
    };
  }) as Schedule[];

  const addMutation = useMutation({
    mutationFn: async (schedule: ScheduleInput) => {
      if (!profile?.id || !couple?.id) return;
      const recurrence = normalizeRecurrencePayload(schedule);
      const { error } = await supabase.from('schedules').insert({
        title: schedule.title,
        description: schedule.description,
        start_date: schedule.start_date,
        end_date: schedule.end_date,
        category: schedule.category,
        color: schedule.color,
        ...recurrence,
        couple_id: couple.id,
        writer_id: profile.id
      });
      if (error) throw error;
    },
    onSuccess: invalidateScheduleQueries,
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string, updates: Partial<Schedule> }) => {
      if (!profile?.id) return;

      const originalSchedule = schedules.find(s => s.id === id);
      if (!originalSchedule) return;

      let finalUpdates: Record<string, any> = { ...updates };

      if ('recurrence_type' in updates) {
        finalUpdates = {
          ...finalUpdates,
          ...normalizeRecurrencePayload(updates),
        };
      }
      
      if (originalSchedule.writer_id !== profile.id && updates.category && updates.category !== 'couple') {
        const inverseCategory = updates.category === 'me' ? 'partner' : 'me';
        finalUpdates.category = inverseCategory;
        finalUpdates.color = CATEGORY_CONFIG[inverseCategory as keyof typeof CATEGORY_CONFIG].color;
      }

      const { error: updateError } = await supabase.from('schedules').update(finalUpdates).eq('id', id);
      if (updateError) throw updateError;
    },
    onSuccess: invalidateScheduleQueries,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error: deleteError } = await supabase.from('schedules').delete().eq('id', id);
      if (deleteError) throw deleteError;
    },
    onSuccess: invalidateScheduleQueries,
  });

  const updateRecurringMutation = useMutation({
    mutationFn: async ({ masterId, occurrenceDate, scope, updates }: UpdateRecurringParams) => {
      if (!profile?.id) return;
      const recurrence = normalizeRecurrencePayload(updates);
      const { error } = await supabase.rpc('edit_recurring_schedule_instance', {
        p_master_id: masterId,
        p_original_date: occurrenceDate,
        p_scope: scope,
        p_payload: {
          title: updates.title,
          description: updates.description,
          start_date: updates.start_date,
          end_date: updates.end_date,
          viewer_category: updates.category,
          ...recurrence,
        },
      });
      if (error) throw error;
    },
    onSuccess: invalidateScheduleQueries,
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['schedules', couple?.id] });
    },
  });

  const deleteRecurringMutation = useMutation({
    mutationFn: async ({ masterId, occurrenceDate, scope }: DeleteRecurringParams) => {
      if (!profile?.id) return;
      const { error } = await supabase.rpc('delete_recurring_schedule_instance', {
        p_master_id: masterId,
        p_original_date: occurrenceDate,
        p_scope: scope,
      });
      if (error) throw error;
    },
    onSuccess: invalidateScheduleQueries,
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['schedules', couple?.id] });
    },
  });

  return (
    <SchedulesContext.Provider value={{
      schedules,
      loading,
      addSchedule: (s) => addMutation.mutateAsync(s),
      updateSchedule: (id, updates) => updateMutation.mutateAsync({ id, updates }),
      deleteSchedule: (id) => deleteMutation.mutateAsync(id),
      updateRecurringSchedule: (params) => updateRecurringMutation.mutateAsync(params),
      deleteRecurringSchedule: (params) => deleteRecurringMutation.mutateAsync(params),
      refresh: async () => { await refetch(); }
    }}>
      {children}
    </SchedulesContext.Provider>
  );
};

export const useSchedulesContext = () => {
  const context = useContext(SchedulesContext);
  if (context === undefined) {
    throw new Error('useSchedulesContext must be used within a SchedulesProvider');
  }
  return context;
};
