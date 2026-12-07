import { useEffect } from "react";
import { Pill } from "lucide-react";
import { useStore } from "../../data/store";
import { TodayDoses } from "../../components/saferDoses";
import { MedHistoryLinks, PrnList } from "../../components/asNeeded";
import { EmptyState } from "../../components/ui";
import { emptyCopy } from "../../components/emptyCopy";

/** CC-243: Family member sees today's doses and who recorded each one, so he never records one twice. */
export default function FamilyDoses() {
  const { state, actions } = useStore();
  useEffect(() => { actions.logView("today's doses"); }, [actions]);
  // CC-336: with no medicines on Elder's list, say so and who adds them. Family member can't add medicines.
  const none = !state.meds.some((m) => !m.stopped);
  return (
    <div className="page narrow stack">
      <div className="page-head"><div><p className="page-kicker">Elder's medicines</p><h1>Today's doses</h1></div></div>
      {none ? <EmptyState icon={Pill} {...emptyCopy("meds", false)} /> : (
        <>
          <TodayDoses />
          {/* CC-242, CC-245: as-needed medicines, and each medicine's last 14 days while Elder shares them. */}
          <PrnList />
          <MedHistoryLinks />
        </>
      )}
    </div>
  );
}
