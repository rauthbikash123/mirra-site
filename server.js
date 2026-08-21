// MIRRA — backend server
// Serves the site AND securely talks to Replicate (your API key stays here,
// never in the browser) to generate the AI try-on image.

const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Allow large base64 image uploads in the request body
app.use(express.json({ limit: '15mb' }));
app.use(express.static(__dirname));

app.post('/api/tryon', async (req, res) => {
  try {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) {
      return res.status(500).json({
        error:
          'No Replicate API token configured on the server yet. Add REPLICATE_API_TOKEN in Render → Environment.'
      });
    }

    const { personImage, garmentImage } = req.body;
    if (!personImage || !garmentImage) {
      return res.status(400).json({ error: 'Both photos are required.' });
    }

    // Call the model by name (not a pinned version id) so this always uses
    // whatever the current version is — avoids breaking when the model updates.
    const createResp = await fetch(
      'https://api.replicate.com/v1/models/cuuupid/idm-vton/predictions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'wait'
        },
        body: JSON.stringify({
          input: {
            human_img: personImage,
            garm_img: garmentImage,
            garment_des: 'clothing item'
          }
        })
      }
    );

    const prediction = await createResp.json();

    if (!createResp.ok) {
      return res.status(502).json({
        error: prediction?.detail || 'Replicate rejected the request.'
      });
    }

    if (prediction.status === 'succeeded') {
      return res.json({ output: prediction.output });
    }

    // If it didn't finish within the wait window, hand back the id so the
    // client can poll for the result.
    return res.json({ predictionId: prediction.id, status: prediction.status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong generating the try-on.' });
  }
});

// Poll endpoint, used only if the first call didn't finish in time
app.get('/api/tryon/:id', async (req, res) => {
  try {
    const token = process.env.REPLICATE_API_TOKEN;
    const resp = await fetch(
      `https://api.replicate.com/v1/predictions/${req.params.id}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Could not check status.' });
  }
});

app.listen(PORT, () => {
  console.log(`MIRRA server running on port ${PORT}`);
});
