// Bundled by esbuild in the GitHub build into www/native.js and loaded before the page script.
import { BleClient } from '@capacitor-community/bluetooth-le';
import { install } from './ble-shim.mjs';

install(window, BleClient);
