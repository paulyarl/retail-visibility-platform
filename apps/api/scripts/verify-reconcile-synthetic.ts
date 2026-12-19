/**
 * verify-reconcile-synthetic.ts — synthetic grant set reconciled into a
 * target package, exercising veto/in-bag/marketed/sample-limit paths.
 * Writes nothing.
 *
 *   doppler run --config prd -- pnpm exec tsx scripts/verify-reconcile-synthetic.ts [targetPkg]
 */
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { prisma } from '../src/prisma';

async function main() {
  const target = process.argv[2] ?? 'get_seen';
  const content: any = {
    meta: { package_key: target, notes: 'synthetic' },
    tier: { tier_key: 'storefront', trial: true },
    capabilities: {
      grants: [
        'funnel_options_builder_upsell',  // funnel_options veto (module key = veto prefix)
        'social_commerce_meta_pixel',     // social_commerce_options module — vetoed by social_commerce_disabled (module key ≠ veto prefix)
        'org_tab_locations',              // organization_options module — vetoed by org_disabled
        'commerce_full_payment',          // marketed addon on 'seen'
        'social_commerce_flexible',       // premier-tier chooser sentinel
        'funnel_options_disabled',        // veto sentinel
        'custom_weird_grant_xyz',         // not a module key — survives reconcile (S4 catches it later)
      ],
      module_config: {
        funnel_options: ['funnel_options_builder_on', 'funnel_options_flexible'], // vetoed + sentinel picks
      },
    },
    settings: {},
    sample_catalog: { source_stamp: 'TEMPLATE_DEMO', items: new Array(30).fill({ name: 'x' }) },
  };
  const r = await TemplateRegistryService.reconcileCaptureGrants(target, content);
  console.log(JSON.stringify(r, null, 1));
  console.log('notes:', content.meta.notes);
  console.log('remaining module_config:', JSON.stringify(content.capabilities.module_config));
  console.log('samples:', content.sample_catalog.items.length);
}

main().finally(() => prisma.$disconnect());
