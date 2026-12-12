import { useState } from 'react'
import type { OperationalStatus } from '../api'
import { IntegrationCard } from './IntegrationCard'
import { SecretField } from './SecretField'
import { IgdbClientId } from './IgdbClientId'
import { AppriseConnection } from './AppriseConnection'

type Provider = OperationalStatus['providers'][number]

// What each provider needs from an operator: its stored secret (if any) and where the rest comes from.
const needs: Record<string, { logo: string; secret?: string; label?: string; help?: string; unavailable?: string }> = {
    tmdb: { logo: 'tmdb', secret: 'tmdb_read_token', label: 'TMDB read token', help: 'Movies and TV. Use the API Read Access Token from TMDB API settings, not the v3 API key.', unavailable: 'Movie and TV search unavailable until configured.' },
    musicbrainz: { logo: 'musicbrainz', help: 'Music. Public and read-only: nothing to configure.' },
    igdb: { logo: 'igdb', secret: 'igdb_client_secret', label: 'IGDB client secret', help: 'Games. Needs both the client ID and the client secret from your Twitch application; both are saved here.', unavailable: 'Game search unavailable until configured.' },
    apprise: { logo: 'apprise', secret: 'apprise_config_key', label: 'Apprise configuration key', help: 'Outbound notifications through the configured Apprise API.' },
}

// What each provider is used for, under its name (reference metadata-v3).
const providerKinds: Record<string, string> = { tmdb: 'Movies and TV shows', musicbrainz: 'Albums and songs', igdb: 'Games', apprise: 'Notifications' }

export function ProviderIntegrations({ providers, keys, csrfToken, onRequestError, onChanged }: { providers: Provider[]; keys: string[]; csrfToken: string; onRequestError: (error: unknown) => void; onChanged?: () => void }) {
    const [drafts, setDrafts] = useState<Record<string, boolean>>({})
    const setDraft = (key: string, dirty: boolean) => setDrafts(current => ({ ...current, [key]: dirty }))
    const shown = keys.map(key => providers.find(provider => provider.key === key)).filter((provider): provider is Provider => !!provider)
    return <ul className="integrations">{shown.map(provider => {
        const spec = needs[provider.key] ?? { logo: provider.key }
        const configured = provider.configured
        const unavailable = !configured && !provider.note ? needs[provider.key]?.unavailable : undefined
        const status = provider.note ? provider.note : provider.key === 'musicbrainz' ? 'Ready' : configured ? 'Configured' : 'Not Configured'
        return <IntegrationCard key={provider.key} slug={spec.logo} name={provider.name} kinds={providerKinds[provider.key]} status={status} tone={provider.note ? 'warn' : configured ? 'on' : 'off'} configurable={!!spec.secret} meta={provider.key === 'apprise' ? <>{spec.help}<span className="providerFacts"><a href="https://github.com/caronc/apprise" target="_blank" rel="noreferrer">Apprise documentation ↗</a></span></> : provider.key === 'musicbrainz' ? <>{spec.help} <a href="https://musicbrainz.org/" target="_blank" rel="noreferrer">About MusicBrainz<span className="sr-only"> (opens in a new tab)</span> ↗</a></> : <>{spec.help}{unavailable && <> <span className="integrationIssue">{unavailable}</span></>}</>} setUp={!!spec.secret && !configured} modalEditor isDirty={drafts[provider.key] ?? false} onEditorClose={() => setDraft(provider.key, false)}>
            {provider.key === 'igdb' && <IgdbClientId csrfToken={csrfToken} onRequestError={onRequestError} onChanged={onChanged} onDraftChange={dirty => setDraft(provider.key, dirty)} />}
            {provider.key === 'apprise' && <AppriseConnection csrfToken={csrfToken} onRequestError={onRequestError} onChanged={onChanged} onDraftChange={dirty => setDraft(provider.key, dirty)} />}
            {spec.secret && provider.key !== 'apprise' && <SecretField name={spec.secret} label={spec.label ?? spec.secret} csrfToken={csrfToken} onRequestError={onRequestError} appliesImmediately onChanged={onChanged} onDraftChange={dirty => setDraft(provider.key, dirty)} />}
        </IntegrationCard>
    })}</ul>
}
