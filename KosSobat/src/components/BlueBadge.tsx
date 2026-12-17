import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './typography';

type BlueBadgeProps = {
  count: number;
  style?: StyleProp<ViewStyle>;
};

export function BlueBadge({ count, style }: BlueBadgeProps) {
  if (count <= 0) return null;

  return (
    <View style={[styles.badge, style]}>
      <Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -6,
    right: -9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#2563EB',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
});
