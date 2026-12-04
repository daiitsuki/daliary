import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";

export type ActionSheetVariant = "default" | "primary" | "info" | "success" | "warning" | "danger";

export interface ActionSheetItem {
  label: string;
  icon?: React.ElementType;
  onClick: () => void | Promise<void>;
  isDanger?: boolean;
  variant?: ActionSheetVariant;
  color?: string;
  disabled?: boolean;
}

const VARIANT_STYLES: Record<
  ActionSheetVariant,
  {
    buttonHover: string;
    buttonText: string;
    iconColor: string;
    mobileIconBg: string;
    mobileIconColor: string;
  }
> = {
  default: {
    buttonHover: "hover:bg-gray-50 hover:text-gray-900 active:bg-gray-100",
    buttonText: "text-gray-700",
    iconColor: "text-gray-400 group-hover:text-gray-600",
    mobileIconBg: "bg-gray-100/70",
    mobileIconColor: "text-gray-500",
  },
  primary: {
    buttonHover: "hover:bg-rose-50/70 hover:text-rose-600 active:bg-rose-50",
    buttonText: "text-gray-700",
    iconColor: "text-rose-400 group-hover:text-rose-500",
    mobileIconBg: "bg-rose-50 text-rose-500",
    mobileIconColor: "text-rose-500",
  },
  info: {
    buttonHover: "hover:bg-blue-50/70 hover:text-blue-600 active:bg-blue-50",
    buttonText: "text-gray-700",
    iconColor: "text-blue-400 group-hover:text-blue-500",
    mobileIconBg: "bg-blue-50 text-blue-500",
    mobileIconColor: "text-blue-500",
  },
  success: {
    buttonHover: "hover:bg-emerald-50/70 hover:text-emerald-600 active:bg-emerald-50",
    buttonText: "text-gray-700",
    iconColor: "text-emerald-500 group-hover:text-emerald-600",
    mobileIconBg: "bg-emerald-50 text-emerald-600",
    mobileIconColor: "text-emerald-600",
  },
  warning: {
    buttonHover: "hover:bg-amber-50/70 hover:text-amber-600 active:bg-amber-50",
    buttonText: "text-gray-700",
    iconColor: "text-amber-400 group-hover:text-amber-500",
    mobileIconBg: "bg-amber-50 text-amber-500",
    mobileIconColor: "text-amber-500",
  },
  danger: {
    buttonHover: "hover:bg-rose-50/80 active:bg-rose-50",
    buttonText: "text-rose-500",
    iconColor: "text-rose-500",
    mobileIconBg: "bg-rose-50 text-rose-500",
    mobileIconColor: "text-rose-500",
  },
};

export interface ActionSheetOptions {
  title?: string;
  subtitle?: string;
  actions: ActionSheetItem[];
  cancelText?: string;
  /**
   * PC 환경에서 말풍선(Popover)이 표시될 기준 엘리먼트 또는 마우스 이벤트.
   * 제공하지 않을 경우 PC에서도 기본 모달로 렌더링됩니다.
   */
  target?: HTMLElement | React.MouseEvent | React.TouchEvent | DOMRect | null;
}

interface ActionSheetContextType {
  showActionSheet: (options: ActionSheetOptions) => void;
  closeActionSheet: () => void;
}

const ActionSheetContext = createContext<ActionSheetContextType | undefined>(
  undefined,
);

export const ActionSheetProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState<ActionSheetOptions>({ actions: [] });
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 768 : true,
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const showActionSheet = useCallback((opts: ActionSheetOptions) => {
    let rect: DOMRect | null = null;
    if (opts.target) {
      if ("getBoundingClientRect" in opts.target && typeof opts.target.getBoundingClientRect === "function") {
        rect = opts.target.getBoundingClientRect();
      } else if ("currentTarget" in opts.target && opts.target.currentTarget && typeof (opts.target.currentTarget as HTMLElement).getBoundingClientRect === "function") {
        rect = (opts.target.currentTarget as HTMLElement).getBoundingClientRect();
      } else if ("top" in opts.target && "left" in opts.target) {
        rect = opts.target as DOMRect;
      }
    }
    setAnchorRect(rect);
    setOptions(opts);
    setIsOpen(true);
  }, []);

  const closeActionSheet = useCallback(() => {
    setIsOpen(false);
    setAnchorRect(null);
  }, []);

  // ESC 키 닫기
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        closeActionSheet();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeActionSheet]);

  const { title, actions, cancelText = "취소" } = options;

  const handleActionClick = async (action: ActionSheetItem) => {
    if (action.disabled) return;
    closeActionSheet();
    await action.onClick();
  };

  // PC에서 말풍선 위치 계산 (버튼 기준 우측 정렬 또는 좌측 정렬, 위/아래 공간 감지)
  const getPopoverStyle = (): React.CSSProperties => {
    if (!anchorRect) {
      return {};
    }

    const popoverWidth = 176;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    let right: number | undefined = windowWidth - anchorRect.right;
    let left: number | undefined = undefined;

    if (anchorRect.right - popoverWidth < 12) {
      right = undefined;
      left = Math.max(12, anchorRect.left);
    }

    const spaceBelow = windowHeight - anchorRect.bottom;
    const isDropup = spaceBelow < 220 && anchorRect.top > 220;

    let top: number | undefined = anchorRect.bottom + 6;
    let bottom: number | undefined = undefined;

    if (isDropup) {
      top = undefined;
      bottom = windowHeight - anchorRect.top + 6;
    }

    return {
      position: "fixed",
      top: top !== undefined ? `${top}px` : undefined,
      bottom: bottom !== undefined ? `${bottom}px` : undefined,
      left: left !== undefined ? `${left}px` : undefined,
      right: right !== undefined ? `${right}px` : undefined,
      width: `${popoverWidth}px`,
      zIndex: 10002,
    };
  };

  const isPopoverMode = !isMobile && !!anchorRect;

  const sheetContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 z-[10001] ${
            isPopoverMode
              ? ""
              : "flex flex-col justify-end md:justify-center md:items-center p-3 md:p-4"
          }`}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={closeActionSheet}
            className={`absolute inset-0 ${
              isPopoverMode
                ? "bg-transparent cursor-default"
                : "bg-black/40 backdrop-blur-sm"
            }`}
          />

          {isPopoverMode ? (
            /* PC 팝오버 드롭다운 (Daliary 시그니처 둥근 글래스모피즘 스타일) */
            <motion.div
              key="action-sheet-popover"
              initial={{ opacity: 0, scale: 0.92, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -4 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              style={getPopoverStyle()}
              className="bg-white/95 backdrop-blur-xl rounded-[20px] shadow-[0_12px_36px_rgba(0,0,0,0.12),0_1px_2px_rgba(255,255,255,0.8)_inset] border border-white/60 p-1.5 space-y-0.5 overflow-hidden ring-1 ring-black/5"
            >
              {title && (
                <div className="px-3 py-2 border-b border-gray-100/60 mb-0.5">
                  <h4 className="text-[11px] font-bold text-gray-400 truncate">
                    {title}
                  </h4>
                </div>
              )}

              <div className="space-y-0.5">
                {actions.map((action, index) => {
                  const Icon = action.icon;
                  const variant: ActionSheetVariant =
                    action.variant || (action.isDanger ? "danger" : "default");
                  const style = VARIANT_STYLES[variant];

                  return (
                    <button
                      key={index}
                      type="button"
                      disabled={action.disabled}
                      onClick={() => handleActionClick(action)}
                      className={`group w-full px-3.5 py-2.5 flex items-center gap-2.5 text-[13px] font-bold rounded-xl transition-all text-left select-none active:scale-[0.98] ${style.buttonText} ${style.buttonHover} ${action.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      {Icon && (
                        <Icon
                          size={15}
                          className={`${style.iconColor} transition-colors`}
                          strokeWidth={2.2}
                        />
                      )}
                      <span className="truncate">{action.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            /* 모바일 바텀시트 (Daliary 모달 및 팝업 규격) */
            <motion.div
              key="action-sheet-panel"
              initial={
                isMobile ? { y: "100%" } : { opacity: 0, scale: 0.95, y: 12 }
              }
              animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
              exit={
                isMobile ? { y: "100%" } : { opacity: 0, scale: 0.95, y: 12 }
              }
              transition={{
                type: "spring",
                damping: isMobile ? 30 : 25,
                stiffness: isMobile ? 350 : 300,
              }}
              className={`relative z-10 w-full ${
                isMobile
                  ? "max-w-md mx-auto pb-safe space-y-2.5"
                  : "max-w-xs mx-auto"
              }`}
            >
              {/* Action Group Card */}
              <div className="bg-white/95 backdrop-blur-xl rounded-[28px] shadow-[0_12px_40px_rgba(0,0,0,0.12)] border border-white/60 overflow-hidden divide-y divide-gray-100/70 p-1.5">
                {title && (
                  <div className="px-5 py-3 text-center border-b border-gray-100/60">
                    <h4 className="text-xs font-bold text-gray-400 truncate">
                      {title}
                    </h4>
                  </div>
                )}

                <div className="space-y-1 p-1">
                  {actions.map((action, index) => {
                    const Icon = action.icon;
                    const variant: ActionSheetVariant =
                      action.variant || (action.isDanger ? "danger" : "default");
                    const style = VARIANT_STYLES[variant];

                    return (
                      <button
                        key={index}
                        type="button"
                        disabled={action.disabled}
                        onClick={() => handleActionClick(action)}
                        className={`w-full px-5 py-3.5 flex items-center justify-start gap-3.5 text-[15px] font-bold rounded-2xl transition-all select-none active:scale-[0.98] ${style.buttonText} ${style.buttonHover} ${action.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                      >
                        {Icon && (
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.mobileIconBg} ${style.mobileIconColor} transition-colors`}
                          >
                            <Icon size={16} strokeWidth={2.3} />
                          </div>
                        )}
                        <span>{action.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cancel Button */}
              <button
                type="button"
                onClick={closeActionSheet}
                className="w-full py-3.5 rounded-[22px] font-bold text-[15px] bg-white text-gray-600 shadow-[0_4px_16px_rgba(0,0,0,0.06)] border border-gray-100/80 transition-all active:scale-[0.98] active:bg-gray-50 flex items-center justify-center"
              >
                <span>{cancelText}</span>
              </button>
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <ActionSheetContext.Provider value={{ showActionSheet, closeActionSheet }}>
      {children}
      {typeof document !== "undefined" && createPortal(sheetContent, document.body)}
    </ActionSheetContext.Provider>
  );
};

export const useActionSheet = () => {
  const context = useContext(ActionSheetContext);
  if (!context) {
    throw new Error("useActionSheet must be used within an ActionSheetProvider");
  }
  return context;
};
