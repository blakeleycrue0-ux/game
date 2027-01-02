/** Cada madrugada junta los días terminados y borra lo que pasa de 13 meses. */
import type { Config } from '@netlify/functions';
import { close } from '../lib/datos';
export default async () => { console.log('Días cerrados:', await close()); };
export const config: Config = { schedule: '20 3 * * *' };
