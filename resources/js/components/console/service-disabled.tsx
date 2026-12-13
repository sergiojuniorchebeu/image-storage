import { PauseIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import type { ServiceMeta } from '@/lib/services';
import { router } from '@inertiajs/react';
import { useState } from 'react';

/** Banner shown on a service page while that service is switched off. */
export function ServiceDisabled({ service }: { service: ServiceMeta }) {
    const [processing, setProcessing] = useState(false);

    const enable = () => {
        router.patch(
            `/dashboard/services/${service.key}`,
            { enabled: true },
            {
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
            },
        );
    };

    return (
        <div className="border-warning/25 bg-warning-soft flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
                <span className="text-warning mt-0.5">
                    <PauseIcon />
                </span>
                <div>
                    <p className="text-fg text-sm font-medium">
                        {service.name} est désactivé pour ce projet
                    </p>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        Les appels API vers ce service renvoient une erreur tant
                        qu’il n’est pas activé.
                    </p>
                </div>
            </div>
            <Button size="sm" onClick={enable} disabled={processing}>
                Activer {service.name}
            </Button>
        </div>
    );
}
