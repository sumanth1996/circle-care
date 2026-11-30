import { useEffect } from "react";
import { useStore } from "../../data/store";
import { TodayDoses } from "../../components/saferDoses";
import { MedHistoryLinks, PrnList } from "../../components/asNeeded";

/** CC-243: Family member sees today's doses and who recorded each one, so he never records one twice. */
export default function FamilyDoses() {
  const { actions } = useStore();
  useEffect(() => { actions.logView("today's doses"); }, [actions]);
  return (
    <div className="page narrow stack">
      <div className="page-head"><div><p className="page-kicker">Elder's medicines</p><h1>Today's doses</h1></div></div>
      <TodayDoses />
      {/* CC-242, CC-245: as-needed medicines, and each medicine's last 14 days while Elder shares them. */}
      <PrnList />
      <MedHistoryLinks />
    </div>
  );
}
