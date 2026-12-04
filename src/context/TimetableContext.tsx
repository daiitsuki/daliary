import React, { createContext, useContext, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { useCouple } from "../hooks/core/useCouple";
import { MAX_TIMETABLES_PER_USER } from "../utils/timetableUtils";

export interface Timetable {
  id: string;
  couple_id: string;
  owner_id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TimetableBlock {
  id: string;
  created_at: string;
  updated_at: string;
  couple_id: string;
  writer_id: string;
  timetable_id: string;
  title: string;
  day_of_week: number; // 0=일, 1=월, ..., 6=토
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  place_name: string | null;
  place_address: string | null;
  color: string;
  memo: string | null;
}

export type TimetableBlockInput = Omit<
  TimetableBlock,
  "id" | "created_at" | "updated_at" | "couple_id" | "writer_id" | "timetable_id"
> & {
  timetable_id?: string;
};

interface TimetableContextType {
  myTimetables: Timetable[];
  partnerTimetables: Timetable[];
  currentMyTimetable: Timetable | null;
  currentPartnerTimetable: Timetable | null;
  selectMyTimetable: (id: string) => void;
  selectPartnerTimetable: (id: string) => void;
  myBlocks: TimetableBlock[];
  partnerBlocks: TimetableBlock[];
  loading: boolean;
  addBlock: (block: TimetableBlockInput) => Promise<void>;
  addBlocks: (blocks: Array<TimetableBlockInput>) => Promise<void>;
  updateBlock: (id: string, updates: Partial<TimetableBlockInput>) => Promise<void>;
  deleteBlock: (id: string) => Promise<void>;
  clearTimetableBlocks: (timetableId: string) => Promise<void>;
  createTimetable: (name: string, setAsActive?: boolean) => Promise<Timetable>;
  duplicateTimetable: (
    sourceId: string,
    newName: string,
    setAsActive?: boolean,
  ) => Promise<string>;
  renameTimetable: (id: string, name: string) => Promise<void>;
  setActiveTimetable: (id: string) => Promise<void>;
  deleteTimetable: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const TimetableContext = createContext<TimetableContextType | undefined>(
  undefined,
);

export const TimetableProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { couple, profile, loading: coupleLoading } = useCouple();
  const queryClient = useQueryClient();

  const [selectedMyTimetableId, setSelectedMyTimetableId] = useState<
    string | null
  >(null);
  const [selectedPartnerTimetableId, setSelectedPartnerTimetableId] = useState<
    string | null
  >(null);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({
      queryKey: ["timetables", couple?.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["timetable_blocks", couple?.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["timetable_blocks_today", couple?.id],
    });
  };

  const {
    data: allTimetables = [],
    isLoading: timetablesLoading,
    refetch: refetchTimetables,
  } = useQuery({
    queryKey: ["timetables", couple?.id],
    queryFn: async () => {
      if (!couple?.id || !profile?.id) {
        return [];
      }

      const { data, error } = await supabase
        .from("timetables")
        .select(
          "id, couple_id, owner_id, name, is_active, created_at, updated_at",
        )
        .eq("couple_id", couple.id)
        .order("created_at", { ascending: true });

      if (error) {
        throw error;
      }
      return data;
    },
    enabled: !!couple?.id && !!profile?.id && !coupleLoading,
  });

  const {
    data: allBlocks = [],
    isLoading: blocksLoading,
    refetch: refetchBlocks,
  } = useQuery({
    queryKey: ["timetable_blocks", couple?.id],
    queryFn: async () => {
      if (!couple?.id || !profile?.id) {
        return [];
      }

      const { data, error } = await supabase
        .from("timetable_blocks")
        .select(
          "id, created_at, updated_at, couple_id, writer_id, timetable_id, title, day_of_week, start_time, end_time, place_name, place_address, color, memo",
        )
        .eq("couple_id", couple.id)
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true });

      if (error) {
        throw error;
      }
      return data;
    },
    enabled: !!couple?.id && !!profile?.id && !coupleLoading,
  });

  const myTimetables = allTimetables.filter((t) => t.owner_id === profile?.id);
  const partnerTimetables = allTimetables.filter(
    (t) => t.owner_id !== profile?.id,
  );

  const currentMyTimetable =
    myTimetables.find((t) => t.id === selectedMyTimetableId) ??
    myTimetables.find((t) => t.is_active) ??
    myTimetables[0] ??
    null;

  const currentPartnerTimetable =
    partnerTimetables.find((t) => t.id === selectedPartnerTimetableId) ??
    partnerTimetables.find((t) => t.is_active) ??
    partnerTimetables[0] ??
    null;

  const myBlocks = currentMyTimetable
    ? allBlocks.filter((b) => b.timetable_id === currentMyTimetable.id)
    : [];
  const partnerBlocks = currentPartnerTimetable
    ? allBlocks.filter((b) => b.timetable_id === currentPartnerTimetable.id)
    : [];

  const createTimetableMutation = useMutation({
    mutationFn: async ({
      name,
      setAsActive = false,
    }: {
      name: string;
      setAsActive?: boolean;
    }) => {
      if (!profile?.id || !couple?.id) {
        throw new Error("로그인 정보를 확인할 수 없습니다.");
      }
      if (myTimetables.length >= MAX_TIMETABLES_PER_USER) {
        throw new Error(
          `시간표는 최대 ${MAX_TIMETABLES_PER_USER}개까지 만들 수 있습니다.`,
        );
      }

      const trimmed = name.trim();
      if (!trimmed) {
        throw new Error("시간표 이름을 입력해주세요.");
      }

      const { data, error } = await supabase
        .from("timetables")
        .insert({
          couple_id: couple.id,
          owner_id: profile.id,
          name: trimmed,
          is_active: false,
        })
        .select(
          "id, couple_id, owner_id, name, is_active, created_at, updated_at",
        )
        .single();

      if (error) {
        throw error;
      }

      const created: Timetable = data;
      if (setAsActive && !created.is_active) {
        const { error: rpcError } = await supabase.rpc("set_active_timetable", {
          p_timetable_id: created.id,
        });
        if (rpcError) {
          throw rpcError;
        }
        created.is_active = true;
      }

      setSelectedMyTimetableId(created.id);
      return created;
    },
    onSuccess: invalidateAll,
  });

  const duplicateTimetableMutation = useMutation({
    mutationFn: async ({
      sourceId,
      newName,
      setAsActive = false,
    }: {
      sourceId: string;
      newName: string;
      setAsActive?: boolean;
    }) => {
      if (!profile?.id || !couple?.id) {
        throw new Error("로그인 정보를 확인할 수 없습니다.");
      }
      if (myTimetables.length >= MAX_TIMETABLES_PER_USER) {
        throw new Error(
          `시간표는 최대 ${MAX_TIMETABLES_PER_USER}개까지 만들 수 있습니다.`,
        );
      }

      const trimmed = newName.trim();
      if (!trimmed) {
        throw new Error("새 시간표 이름을 입력해주세요.");
      }

      const { data, error } = await supabase.rpc("duplicate_timetable", {
        p_source_id: sourceId,
        p_new_name: trimmed,
        p_set_active: setAsActive,
      });

      if (error) {
        throw error;
      }

      if (typeof data !== "string") {
        throw new Error("복제된 시간표 ID를 받지 못했습니다.");
      }

      setSelectedMyTimetableId(data);
      return data;
    },
    onSuccess: invalidateAll,
  });

  const renameTimetableMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      if (!profile?.id) {
        throw new Error("로그인 정보를 확인할 수 없습니다.");
      }
      const trimmed = name.trim();
      if (!trimmed) {
        throw new Error("시간표 이름을 입력해주세요.");
      }

      const { error } = await supabase
        .from("timetables")
        .update({ name: trimmed })
        .eq("id", id)
        .eq("owner_id", profile.id);

      if (error) {
        throw error;
      }
    },
    onSuccess: invalidateAll,
  });

  const setActiveTimetableMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("set_active_timetable", {
        p_timetable_id: id,
      });
      if (error) {
        throw error;
      }
      setSelectedMyTimetableId(id);
    },
    onSuccess: invalidateAll,
  });

  const deleteTimetableMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!profile?.id) {
        throw new Error("로그인 정보를 확인할 수 없습니다.");
      }
      const { error } = await supabase
        .from("timetables")
        .delete()
        .eq("id", id)
        .eq("owner_id", profile.id);

      if (error) {
        throw error;
      }
      if (selectedMyTimetableId === id) {
        setSelectedMyTimetableId(null);
      }
    },
    onSuccess: invalidateAll,
  });

  const addBlocksMutation = useMutation({
    mutationFn: async (blocks: Array<TimetableBlockInput>) => {
      if (!profile?.id || !couple?.id || blocks.length === 0) {
        return;
      }

      let targetTimetableId =
        blocks[0]?.timetable_id ?? currentMyTimetable?.id ?? null;

      if (!targetTimetableId) {
        const { data: created, error: createError } = await supabase
          .from("timetables")
          .insert({
            couple_id: couple.id,
            owner_id: profile.id,
            name: "기본 시간표",
            is_active: true,
          })
          .select("id")
          .single();

        if (createError) {
          throw createError;
        }
        const createdId: string = created.id;
        targetTimetableId = createdId;
        setSelectedMyTimetableId(createdId);
      }

      const rows = blocks.map(({ timetable_id: blockTimetableId, ...rest }) => ({
        ...rest,
        couple_id: couple.id,
        writer_id: profile.id,
        timetable_id: blockTimetableId ?? targetTimetableId,
      }));

      const { error } = await supabase.from("timetable_blocks").insert(rows);
      if (error) {
        throw error;
      }
    },
    onSuccess: invalidateAll,
  });

  const updateMutation = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string;
      updates: Partial<TimetableBlockInput>;
    }) => {
      const target = allBlocks.find((b) => b.id === id);
      if (!target) {
        throw new Error("수정할 시간표 블록을 찾을 수 없습니다.");
      }
      if (target.writer_id !== profile?.id) {
        throw new Error("본인의 시간표만 수정할 수 있습니다.");
      }

      const { error } = await supabase
        .from("timetable_blocks")
        .update(updates)
        .eq("id", id);
      if (error) {
        throw error;
      }
    },
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("timetable_blocks")
        .delete()
        .eq("id", id);
      if (error) {
        throw error;
      }
    },
    onSuccess: invalidateAll,
  });

  const clearTimetableBlocksMutation = useMutation({
    mutationFn: async (timetableId: string) => {
      if (!profile?.id) {
        return;
      }
      const { error } = await supabase
        .from("timetable_blocks")
        .delete()
        .eq("timetable_id", timetableId)
        .eq("writer_id", profile.id);
      if (error) {
        throw error;
      }
    },
    onSuccess: invalidateAll,
  });

  return (
    <TimetableContext.Provider
      value={{
        myTimetables,
        partnerTimetables,
        currentMyTimetable,
        currentPartnerTimetable,
        selectMyTimetable: setSelectedMyTimetableId,
        selectPartnerTimetable: setSelectedPartnerTimetableId,
        myBlocks,
        partnerBlocks,
        loading: timetablesLoading || blocksLoading,
        addBlock: (block) => addBlocksMutation.mutateAsync([block]),
        addBlocks: (blocks) => addBlocksMutation.mutateAsync(blocks),
        updateBlock: (id, updates) =>
          updateMutation.mutateAsync({ id, updates }),
        deleteBlock: (id) => deleteMutation.mutateAsync(id),
        clearTimetableBlocks: (timetableId) =>
          clearTimetableBlocksMutation.mutateAsync(timetableId),
        createTimetable: (name, setAsActive) =>
          createTimetableMutation.mutateAsync({ name, setAsActive }),
        duplicateTimetable: (sourceId, newName, setAsActive) =>
          duplicateTimetableMutation.mutateAsync({
            sourceId,
            newName,
            setAsActive,
          }),
        renameTimetable: (id, name) =>
          renameTimetableMutation.mutateAsync({ id, name }),
        setActiveTimetable: (id) => setActiveTimetableMutation.mutateAsync(id),
        deleteTimetable: (id) => deleteTimetableMutation.mutateAsync(id),
        refresh: async () => {
          await Promise.all([refetchTimetables(), refetchBlocks()]);
        },
      }}
    >
      {children}
    </TimetableContext.Provider>
  );
};

export const useTimetableContext = () => {
  const context = useContext(TimetableContext);
  if (context === undefined) {
    throw new Error(
      "useTimetableContext must be used within a TimetableProvider",
    );
  }
  return context;
};
