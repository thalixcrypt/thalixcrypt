// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules, Platform} from 'react-native';
import type {PickedFile} from './media';
import type {PickResult} from './photo';

// Teilen an thalixcrypt (0.81, User 23.10.): was eine andere App über „Teilen“ geschickt hat.
// Android: MainActivity → ShareInbox (nur Arbeitsspeicher); iPhone: Share-Erweiterung → App-Group-Ordner.
// Abgeholt wird erst, wenn ein Chat gewählt ist.
export type ShareItem = {index: number; mime: string; name: string; size: number};
export type Shared = {id: string; text: string | null; items: ShareItem[]};

type Native = {
  getShare(): Promise<Shared | null>;
  clearShare(): void;
  shareImage(index: number, side: number): Promise<PickResult>;
  shareFile(index: number, name: string, video: boolean): Promise<PickedFile>;
};
// Android: ShareInbox.kt · iPhone: Share-Erweiterung ios/ShareExt → App-Group-Ordner → ShareInbox.swift
const native = (): Native | undefined =>
  (Platform.OS === 'android' || Platform.OS === 'ios') && (NativeModules.Media as Partial<Native> | undefined)?.getShare ? (NativeModules.Media as Native) : undefined;

export async function getShare(): Promise<Shared | null> {
  try {
    return (await native()?.getShare()) ?? null;
  } catch {
    return null;
  }
}
export const clearShare = () => native()?.clearShare();
export async function shareImage(index: number, side = 1600): Promise<PickResult> {
  try {
    return (await native()?.shareImage(index, side)) ?? {status: 'cancel'};
  } catch {
    return {status: 'cancel'};
  }
}
export async function shareFile(index: number, name: string, video: boolean): Promise<PickedFile> {
  try {
    return (await native()?.shareFile(index, name, video)) ?? {status: 'cancel'};
  } catch {
    return {status: 'cancel'};
  }
}

export const isImage = (i: ShareItem) => i.mime.startsWith('image/') && !i.mime.includes('gif') && !i.mime.includes('svg');
export const isVideo = (i: ShareItem) => i.mime.startsWith('video/');
