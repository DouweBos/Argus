import { findDeviceByStaticKey, type PairedDevice } from "./deviceStore";
import { findAccountDeviceFresh } from "./lifecycle";
import { accountAllowsDevice } from "./trust";

/**
 * Who a handshaking key is, in order (§4.3): a QR-paired device, then a live
 * device on this host's account (materialized on first sight). An account
 * device the log no longer lists is refused even though its record exists.
 */
export async function resolveGatewayDevice(clientPub: string): Promise<{
  device: PairedDevice | null;
  refused: boolean;
}> {
  const paired = await findDeviceByStaticKey(clientPub);
  if (paired) {
    return accountAllowsDevice(paired)
      ? { device: paired, refused: false }
      : { device: null, refused: true };
  }

  return { device: await findAccountDeviceFresh(clientPub), refused: false };
}
