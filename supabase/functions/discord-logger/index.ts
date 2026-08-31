import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const POSTS_WEBHOOK = Deno.env.get('DISCORD_POSTS_WEBHOOK')
const ACCOUNTS_WEBHOOK = Deno.env.get('DISCORD_ACCOUNTS_WEBHOOK')

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { 
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      }
    })
  }

  try {
    const { type, data } = await req.json()
    let webhookUrl = ''
    let content = ''

    if (type === 'post') {
      webhookUrl = POSTS_WEBHOOK || ''
      content = `🚀 **New Script Uploaded!**\n\n**Title:** ${data.title}\n**Uploader:** ${data.uploader}\n**Type:** ${data.type}\n**Link:** https://scripthub.online/#/detail/${data.id}`
    } else if (type === 'account') {
      webhookUrl = ACCOUNTS_WEBHOOK || ''
      content = `👤 **New Account Created!**\n\n**Username:** ${data.username}\n**Join Date:** ${new Date().toLocaleString()}`
    }

    if (!webhookUrl) {
      return new Response(JSON.stringify({ error: 'Webhook URL not configured' }), { 
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      })
    }

    const discordRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    })

    if (!discordRes.ok) {
      throw new Error(`Discord API error: ${discordRes.statusText}`)
    }

    return new Response(JSON.stringify({ success: true }), { 
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    })

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    })
  }
})
