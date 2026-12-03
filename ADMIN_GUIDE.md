# Admin Guide - Adding Adventures

This guide explains how to use the admin interface to add new adventures to your website.

## One-Time Setup: a fine-grained GitHub token

The admin page commits straight to the `ammcavoy/website` repository, which is fixed in `site-config.json`. It only accepts **fine-grained** personal access tokens restricted to that single repository. Classic tokens (`ghp_…`) are rejected because they grant access to every repository on the account.

1. Open https://github.com/settings/personal-access-tokens/new
2. **Token name**: "website admin" (anything you like)
3. **Expiration**: pick a date (90 days or 1 year). You will paste a new token when it expires.
4. **Resource owner**: `ammcavoy`
5. **Repository access**: **Only select repositories** → choose `website`
6. **Permissions → Repository permissions → Contents: Read and write**. Leave everything else at "No access". (GitHub adds Metadata: read automatically.)
7. Generate the token and copy it. It starts with `github_pat_`.
8. Open `admin.html`, paste the token, click **Save Token**. The page checks that the token has write access to `ammcavoy/website`, then shows "✓ Connected". (It cannot verify that the token reaches no other repository; GitHub doesn't expose that. The admin refuses to send requests to any other repository regardless.)

**Security notes**
- The token is stored in your browser's localStorage only. Revoke it at any time at https://github.com/settings/personal-access-tokens.
- The admin refuses to write code files (`.js`, `.html`, `.css`, `.md`), `site-config.json`, `CNAME` and `.github/`, so even a leaked token can't change the admin through the admin.
- The admin page itself is public; the token is the only protection.

## Adding a New Adventure

Once your token is set up, adding an adventure is easy:

### Step 1: Fill Out the Form

1. **Adventure ID**: A unique identifier (lowercase, numbers, hyphens only)
   - Example: `grays-peak-2024` or `maroon-bells-hike`

2. **Title**: The display name of your adventure
   - Example: "Grays Peak Summit" or "Maroon Bells Backpacking"

3. **Date**: When the adventure took place

4. **Description**: Write about your adventure
   - Tell the story, describe conditions, share highlights
   - Can be as long as you want

### Step 2: Upload Files

1. **GPX File**: Upload the route file from onX
   - Must be a `.gpx` file

2. **Photos**: Select all photos you want to include
   - You can select multiple photos at once
   - The first photo is the cover by default
   - Use the radio buttons to select a different cover photo if desired

### Step 3: Upload to GitHub

1. Click **"Upload Adventure to GitHub"**
2. A progress overlay will show the upload status:
   - Preparing upload
   - Getting repository info
   - Reading current data
   - Uploading GPX and photos
   - Creating commit
   - Pushing to GitHub

3. When complete, you'll see:
   - Success message
   - Links to view the commit and files on GitHub
   - The form will reset for the next adventure

### Step 4: Wait for Deployment

- If you're using GitHub Pages, your changes will be live in a few minutes
- The new adventure will appear on your website's Adventures section

## Accessing the Admin Interface

### Option 1: GitHub Pages (Recommended)
Once you push `admin.html` to your repository, you can access it at:
```
https://[your-username].github.io/[repo-name]/admin.html
```

### Option 2: Local Access
Serve the folder (opening the file directly does not work because the page fetches JSON):
```
cd website && python3 -m http.server 8000   # then open http://localhost:8000/admin.html
```
The local admin page still commits to the real repository on GitHub.

## Troubleshooting

### "Only fine-grained tokens are accepted"
- You pasted a classic token. Create a fine-grained one as described above.

### "Token does not have write access"
- The token's Contents permission is read-only, or it was not granted to `website`. Create a new one with `website` selected and Contents: Read and write.

### "The repository changed while you were saving"
- Someone (or another admin tab) pushed between your page load and your save. Reload the page and save again; nothing was written.

### "Blocked request outside the configured repository" / "Refusing to write protected path"
- The admin only writes content files inside `ammcavoy/website`. This is by design.

### Upload fails partway through
- Check your internet connection
- Make sure your token hasn't expired
- Check the browser console (F12) for specific error messages
- Try refreshing the page and uploading again

### Photos are too large / Upload is slow / "Failed to fetch" mid-upload
- Photos are resized in the browser before upload (longest edge 2000 px, JPEG 85%), so a 10 MB phone photo becomes well under 1 MB. You don't need to resize them yourself.
- A dropped connection on one photo is retried automatically (up to 4 attempts). If the whole save still fails, just click **Save to GitHub** again: photos that already uploaded are not re-sent.
- HEIC/HEIF photos can't be decoded by Chrome; export them as JPEG first (Safari handles them).
- GPX files are small and should upload quickly

## Tips

1. **Organize Your Photos**: Before uploading, rename photos on your computer so they're in the order you want them displayed

2. **Choose a Good Cover Photo**: This is the first image visitors see - pick one that represents the adventure well

3. **Write Engaging Descriptions**: Share what made the adventure special, challenges you faced, tips for others

4. **Use Descriptive IDs**: Make adventure IDs descriptive and include the year for easy reference

5. **Test Locally First**: After uploading, visit your website to make sure everything looks correct

## File Structure

After uploading, your adventure files will be organized like this:
```
adventures/
├── adventures.json                        # Metadata for all adventures
├── grays-peak-2024/
│   ├── route-1764700000000-0.gpx         # GPX files: <type>-<timestamp>-<n>.gpx
│   ├── waypoints-1764700000000-1.gpx
│   ├── cover-1764700000000.jpg           # Cover photo
│   ├── photo-1764700000000-1.jpg         # Additional photos
│   └── photo-1764700000000-2.jpg
└── your-next-adventure/
    └── ...
```
File names carry the upload timestamp so editing an adventure later never overwrites an earlier photo. Removing a photo or GPX file in the editor, or deleting the adventure, also deletes the file from the repository.

## Questions or Issues?

If you encounter any problems or have questions about using the admin interface, check the browser console (F12 → Console tab) for detailed error messages.
