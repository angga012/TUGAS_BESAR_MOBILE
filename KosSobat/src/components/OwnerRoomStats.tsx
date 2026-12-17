import { CheckCircle2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Text } from './typography';

interface OwnerRoomStatsProps {
  occupiedCount: number;
}

export function OwnerRoomStats({ occupiedCount }: OwnerRoomStatsProps) {
  return (
    <View style={styles.card}>
      <View style={styles.iconBox}>
        <CheckCircle2 size={20} color="#15803D" />
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.label}>Kamar terisi</Text>
        <Text style={styles.subtitle}>Jumlah kamar yang sedang ditempati penghuni</Text>
      </View>
      <View style={styles.countBadge}>
        <Text style={styles.value}>{occupiedCount}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  label: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 11,
  },
  countBadge: {
    minWidth: 44,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    color: '#1D4ED8',
    fontSize: 20,
    fontWeight: '900',
  },
});
