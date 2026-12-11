import React from 'react';
import { Text } from 'react-native';

const icon = (name: string) => function MockIcon() { return <Text accessibilityLabel={name} />; };

export const ArrowLeft = icon('ArrowLeft');
export const Bell = icon('Bell');
export const CalendarDays = icon('CalendarDays');
export const Info = icon('Info');
export const Megaphone = icon('Megaphone');
export const Plus = icon('Plus');
export const Pencil = icon('Pencil');
export const RefreshCw = icon('RefreshCw');
export const Send = icon('Send');
export const Trash2 = icon('Trash2');
