-- SimplePayOrder: megkülönbözteti a csomag-előfizetési és az add-on rendeléseket,
-- hogy az IPN handler a Subscription.plan helyett az addons JSON-t frissítse add-on esetén.
-- Nullable/default oszlopok — a meglévő sorok visszafelé kompatibilisek maradnak (kind='plan').

ALTER TABLE "SimplePayOrder" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'plan';
ALTER TABLE "SimplePayOrder" ADD COLUMN "addonType" TEXT;
