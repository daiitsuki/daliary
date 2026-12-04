import { useUserStats } from "../../hooks";
import {
  CalendarCheck,
  MessageCircleQuestion,
  MapPin,
  MessageSquare,
  Heart,
  Coins,
  Loader2,
} from "lucide-react";

export default function ActivityStatsSection({
  profileId,
}: {
  profileId?: string;
}) {
  const { data: stats, isLoading, error } = useUserStats(profileId);

  if (!profileId) return null;

  return (
    <section className="space-y-3">
      <div className="mb-3 flex items-center justify-between px-2">
        <h2 className="text-lg font-bold tracking-tight text-gray-800">
          나의 활동 기록
        </h2>
      </div>

      <div className="rounded-[28px] border border-rose-100/30 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-rose-400" />
          </div>
        ) : error ? (
          <div className="rounded-xl bg-rose-50/50 py-8 text-center text-[11px] font-bold text-rose-400">
            기록을 불러오지 못했어요.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              icon={<CalendarCheck className="h-4 w-4 text-emerald-500" />}
              label="누적 출석"
              value={`${stats?.attendances || 0}일`}
              bg="bg-emerald-50"
            />
            <StatCard
              icon={<MessageCircleQuestion className="h-4 w-4 text-blue-500" />}
              label="답변한 질문"
              value={`${stats?.answers || 0}개`}
              bg="bg-blue-50"
            />
            <StatCard
              icon={<MapPin className="h-4 w-4 text-rose-500" />}
              label="방문 인증"
              value={`${stats?.visits || 0}곳`}
              bg="bg-rose-50"
            />
            <StatCard
              icon={<MessageSquare className="h-4 w-4 text-indigo-500" />}
              label="댓글"
              value={`${stats?.comments || 0}개`}
              bg="bg-indigo-50"
            />
            <StatCard
              icon={<Heart className="h-4 w-4 text-pink-500" />}
              label="누른 하트"
              value={`${stats?.likes || 0}번`}
              bg="bg-pink-50"
            />
            <StatCard
              icon={<Coins className="h-4 w-4 text-amber-500" />}
              label="총 획득 포인트"
              value={`${(stats?.total_points || 0).toLocaleString()}P`}
              bg="bg-amber-50"
            />
          </div>
        )}
      </div>
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  bg,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  bg: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-gray-100/80 bg-gray-50/50 p-3.5">
      <div className="flex items-center gap-2">
        <div className={`rounded-full p-1.5 ${bg}`}>{icon}</div>
        <span className="text-[11px] font-bold text-gray-500">{label}</span>
      </div>
      <div className="ml-1 text-sm font-black text-gray-800">{value}</div>
    </div>
  );
}
