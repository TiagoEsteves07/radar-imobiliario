import { notFound } from 'next/navigation';
import { Radar } from '@/components/radar';
import { fixtures } from '@/lib/fixtures';
export default function Demo() {
  if (process.env.RADAR_DEMO !== '1') notFound();
  return (
    <Radar
      initial={fixtures}
      workspace="Procura partilhada"
      email=""
      integrated={false}
      demo
    />
  );
}
