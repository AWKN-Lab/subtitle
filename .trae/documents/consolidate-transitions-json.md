# Plan: Consolidate Transition JSON Files into transitions.json

## Task Summary
Read 14 JianYing transition category JSON files, extract and transform each effect into a simplified flat object, and write the consolidated result to `transitions.json`.

## Source Structure (confirmed by reading files)

Each source JSON file has the structure:
```
{
  "data": {
    "CategoryEffects": {
      "Effects": [ ... effect objects ... ],
      "CategoryKey": "diehua123"  // matches filename without .json
    }
  }
}
```

Each effect object contains:
- `ResourceId` → resource_id
- `Name` → name
- `EffectId` → effect_id
- `EffectType` → type
- `FileUrl.Uri` → file_url
- `IconUrl.Uri` → icon_url
- `Extra` (JSON string) → parse for `is_vip` (default false)
- `SdkExtra` (JSON string) → parse for `transition.defaultDura` (seconds) and `transition.isOverlap` (default true)

## Category Name Mapping (hardcoded, no CategoryName in source JSON)

| category_id    | category_name  |
|----------------|----------------|
| diehua123      | 叠化           |
| fenge123       | 分割           |
| guangxiao123   | 光效           |
| guzhang123     | 故障           |
| hot            | 热门           |
| huandengpian123| 幻灯片         |
| hudongemoji123 | 互动Emoji      |
| mgdonghua123   | MG动画         |
| mohu123        | 模糊           |
| niuqu123       | 扭曲           |
| paishe123      | 拍摄           |
| yunjing123     | 运镜           |
| ziran123       | 自然           |
| zongyi123      | 综艺           |

## Field Extraction Rules

| Output Field      | Source Path                        | Transform / Default                    |
|-------------------|------------------------------------|----------------------------------------|
| resource_id       | effect.ResourceId                  | as-is (string)                         |
| name              | effect.Name                        | as-is (string)                         |
| category_id       | file's CategoryKey                 | as-is (string)                         |
| category_name     | hardcoded mapping above            | as-is (string)                         |
| effect_id         | effect.EffectId                    | as-is (string)                         |
| is_vip            | JSON.parse(effect.Extra).is_vip    | boolean, default false                 |
| default_duration  | JSON.parse(effect.SdkExtra).transition.defaultDura | number × 1,000,000 (seconds → microseconds) |
| is_overlap        | JSON.parse(effect.SdkExtra).transition.isOverlap | boolean, default true |
| type              | effect.EffectType                  | as-is (number)                         |
| file_url          | effect.FileUrl.Uri                 | as-is (string)                         |
| icon_url          | effect.IconUrl.Uri                 | as-is (string)                         |

## Implementation Steps

### Step 1: Write a Node.js extraction script
- Create a temporary script that reads all 14 JSON files
- Parses each file's `data.CategoryEffects.Effects` array
- Extracts the 11 fields per effect using the rules above
- Collects all effects into a single array
- Writes the result as formatted JSON to the target file

### Step 2: Run the script
- Execute the Node.js script
- Verify the output file is created and contains valid JSON

### Step 3: Validate the output
- Check that the output file has the expected number of effects
- Spot-check a few entries for correctness (is_vip, default_duration conversion, is_overlap)
- Verify JSON is valid and properly formatted

### Step 4: Clean up
- Remove the temporary extraction script

## Output Format

```json
[
  {
    "resource_id": "6724239388189921806",
    "name": "闪黑",
    "category_id": "diehua123",
    "category_name": "叠化",
    "effect_id": "321493",
    "is_vip": false,
    "default_duration": 500000,
    "is_overlap": false,
    "type": 0,
    "file_url": "13968cfcb6ace0ddd6d347b149f85289",
    "icon_url": "91d374d5e6e8db038834046659abaa5b"
  },
  ...
]
```

## Risk Assessment
- **Low risk**: This is a read-only extraction from source files, writing to a new target file
- **No existing file to overwrite**: `transitions.json` does not yet exist in the target directory
- **Data integrity**: All extraction is deterministic with clear defaults for missing fields
- **Rollback**: Simply delete the output file if something is wrong

## Files
- **Source dir**: `C:\Users\10919\Desktop\AWKN-Lab\视频字幕\jianyin_agent_extracted\src\nodeapi\drafts\data\zhuanchang\`
- **Target file**: `C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\src\jianyin_draft\data\transitions.json`
- **Temp script**: `C:\Users\10919\Desktop\AWKN-Lab\视频字幕\extract_transitions.js` (will be deleted after)
