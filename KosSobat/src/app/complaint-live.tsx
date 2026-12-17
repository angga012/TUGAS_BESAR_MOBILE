import { useLocalSearchParams } from 'expo-router';
import { ReportsWorkspace } from '../components/ReportsWorkspace';

export default function ComplaintScreen() {
  const { reportId } = useLocalSearchParams<{ reportId?: string }>();
  return <ReportsWorkspace role="penghuni" selectedReportId={reportId} />;
}
