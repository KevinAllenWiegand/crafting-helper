RecipeExporterDB = RecipeExporterDB or {}

local pendingExport = false

local function ResolveReagentName(recipeID, slot, itemID)
    -- 1. Use slot.slotIndex (the actual schematic slot ID, not the array index)
    if C_TradeSkillUI.GetRecipeReagentItemLink and slot and slot.slotIndex then
        local link = C_TradeSkillUI.GetRecipeReagentItemLink(recipeID, slot.slotIndex)
        if link then
            local linkName = link:match("%[(.-)%]")
            if linkName and linkName ~= "" then
                return linkName
            end
        end
    end

    -- 2. Standard item cache APIs
    if itemID then
        local name = C_Item.GetItemNameByID(itemID)
        if name and name ~= "" then return name end

        if GetItemInfo then
            local infoName = GetItemInfo(itemID)
            if infoName and infoName ~= "" then return infoName end
        end

        -- 3. Tooltip data fallback
        if C_TooltipInfo and C_TooltipInfo.GetItemByID then
            local tip = C_TooltipInfo.GetItemByID(itemID)
            if tip and tip.lines and tip.lines[1] and tip.lines[1].leftText then
                local tipName = tip.lines[1].leftText
                if tipName ~= "" and tipName ~= RETRIEVING_ITEM_INFO then
                    return tipName
                end
            end
        end
    end

    return nil
end

local function RunModernExport()
    local recipeIDs = C_TradeSkillUI.GetAllRecipeIDs()
    if not recipeIDs or #recipeIDs == 0 then return false end

    local profName = "Unknown Profession"
    if C_TradeSkillUI.GetBaseProfessionInfo then
        local baseInfo = C_TradeSkillUI.GetBaseProfessionInfo()
        if baseInfo and baseInfo.professionName then
            profName = baseInfo.professionName
        end
    end
    if profName == "Unknown Profession" and C_TradeSkillUI.GetTradeSkillLine then
        local _, lineName = C_TradeSkillUI.GetTradeSkillLine()
        if lineName then profName = lineName end
    end

    local profData = {}
    local unresolvedCount = 0

    for _, recipeID in ipairs(recipeIDs) do
        local info = C_TradeSkillUI.GetRecipeInfo(recipeID)
        if info and info.learned then
            local categoryName = "Uncategorized"
            if info.categoryID and C_TradeSkillUI.GetCategoryInfo then
                local catInfo = C_TradeSkillUI.GetCategoryInfo(info.categoryID)
                if catInfo and catInfo.name then
                    categoryName = catInfo.name
                end
            end

            local yieldMin, yieldMax = 1, 1
            local materials = {}

            if C_TradeSkillUI.GetRecipeSchematic then
                local schematic = C_TradeSkillUI.GetRecipeSchematic(recipeID, false)
                if schematic then
                    yieldMin = schematic.quantityMin or 1
                    yieldMax = schematic.quantityMax or yieldMin

                    if schematic.reagentSlotSchematics then
                        for _, slot in ipairs(schematic.reagentSlotSchematics) do
                            if slot.required and slot.reagents and slot.reagents[1] then
                                local itemID = slot.reagents[1].itemID
                                local itemName = ResolveReagentName(recipeID, slot, itemID)

                                if not itemName then
                                    unresolvedCount = unresolvedCount + 1
                                    itemName = "Item #" .. tostring(itemID or "Unknown")
                                end

                                table.insert(materials, {
                                    name = itemName,
                                    count = slot.quantityRequired or 1
                                })
                            end
                        end
                    end
                end
            end

            table.insert(profData, {
                category = categoryName,
                recipe = info.name or ("Recipe #" .. tostring(recipeID)),
                yieldMin = yieldMin,
                yieldMax = yieldMax,
                materials = materials
            })
        end
    end

    RecipeExporterDB[profName] = profData
    if unresolvedCount > 0 then
        print("|cffffff00[RecipeExporter]|r Saved " .. #profData .. " recipes for " .. profName .. " (" .. unresolvedCount .. " unresolved IDs remaining).")
    else
        print("|cff00ff00[RecipeExporter]|r Saved " .. #profData .. " recipes for " .. profName .. " with 100% resolved names!")
    end
    return true
end

local function PrepareModernExport()
    if not C_TradeSkillUI or not C_TradeSkillUI.GetAllRecipeIDs then
        return false
    end

    local recipeIDs = C_TradeSkillUI.GetAllRecipeIDs()
    if not recipeIDs or #recipeIDs == 0 then
        return false
    end

    local missingIDs = {}
    local seen = {}

    for _, recipeID in ipairs(recipeIDs) do
        local info = C_TradeSkillUI.GetRecipeInfo(recipeID)
        if info and info.learned and C_TradeSkillUI.GetRecipeSchematic then
            local schematic = C_TradeSkillUI.GetRecipeSchematic(recipeID, false)
            if schematic and schematic.reagentSlotSchematics then
                for _, slot in ipairs(schematic.reagentSlotSchematics) do
                    if slot.required and slot.reagents and slot.reagents[1] then
                        local itemID = slot.reagents[1].itemID
                        if itemID and not seen[itemID] then
                            seen[itemID] = true
                            if not ResolveReagentName(recipeID, slot, itemID) then
                                table.insert(missingIDs, itemID)
                            end
                        end
                    end
                end
            end
        end
    end

    if #missingIDs == 0 then
        RunModernExport()
        return true
    end

    pendingExport = true
    local remaining = #missingIDs
    print("|cffffff00[RecipeExporter]|r Loading " .. remaining .. " uncached items via ItemMixin...")

    -- Use Blizzard's native ItemMixin callback, which reliably fires when each item loads
    for _, itemID in ipairs(missingIDs) do
        if Item and Item.CreateFromItemID then
            local item = Item:CreateFromItemID(itemID)
            item:ContinueOnItemLoad(function()
                if not pendingExport then return end
                remaining = remaining - 1
                if remaining <= 0 then
                    pendingExport = false
                    RunModernExport()
                end
            end)
        else
            C_Item.RequestLoadItemDataByID(itemID)
        end
    end

    -- Safety timeout (4 seconds) in case an invalid/deprecated ID never loads
    C_Timer.After(4, function()
        if pendingExport then
            pendingExport = false
            RunModernExport()
        end
    end)

    return true
end

SLASH_RECIPEEXPORTER1 = "/exportrecipes"
SlashCmdList["RECIPEEXPORTER"] = function()
    if (ProfessionsFrame and ProfessionsFrame:IsShown()) or (C_TradeSkillUI and C_TradeSkillUI.IsTradeSkillReady and C_TradeSkillUI.IsTradeSkillReady()) then
        if PrepareModernExport() then return end
    end
    print("|cffff0000[RecipeExporter]|r Could not detect an open profession window. Open a profession and type /exportrecipes.")
end
