import { useTimetableContext } from "../../context/TimetableContext";
import type {
  Timetable,
  TimetableBlock,
  TimetableBlockInput,
} from "../../context/TimetableContext";

export type { Timetable, TimetableBlock, TimetableBlockInput };

/**
 * useTimetable 훅은 TimetableContext를 통해
 * 전역으로 캐싱된 다중 시간표 목록과 블록 조작 메서드를 제공합니다.
 */
export const useTimetable = () => {
  const context = useTimetableContext();

  return {
    myTimetables: context.myTimetables,
    partnerTimetables: context.partnerTimetables,
    currentMyTimetable: context.currentMyTimetable,
    currentPartnerTimetable: context.currentPartnerTimetable,
    selectMyTimetable: context.selectMyTimetable,
    selectPartnerTimetable: context.selectPartnerTimetable,
    myBlocks: context.myBlocks,
    partnerBlocks: context.partnerBlocks,
    loading: context.loading,
    addBlock: context.addBlock,
    addBlocks: context.addBlocks,
    updateBlock: context.updateBlock,
    deleteBlock: context.deleteBlock,
    clearTimetableBlocks: context.clearTimetableBlocks,
    createTimetable: context.createTimetable,
    duplicateTimetable: context.duplicateTimetable,
    renameTimetable: context.renameTimetable,
    setActiveTimetable: context.setActiveTimetable,
    deleteTimetable: context.deleteTimetable,
    refresh: context.refresh,
  };
};
