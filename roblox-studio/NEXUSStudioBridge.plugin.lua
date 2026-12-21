-- NEXUS AI · Roblox Studio Bridge
-- Install: Roblox Studio > Plugins > Plugins Folder, save this file as NEXUSStudioBridge.plugin.lua.
-- Enable HTTP Requests in Studio settings. Pair using a code from NEXUS AI.
local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local Selection = game:GetService("Selection")
local toolbar = plugin:CreateToolbar("NEXUS AI")
local openButton = toolbar:CreateButton("NEXUS Studio", "Open NEXUS AI Studio bridge", "rbxassetid://4458901886")
local widgetInfo = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, true, false, 360, 420, 300, 300)
local widget = plugin:CreateDockWidgetPluginGui("NEXUSStudioBridge", widgetInfo)
widget.Title = "NEXUS AI · Studio"
local BASE = "https://nexus-ai-bot-kt4w.onrender.com"
local token = plugin:GetSetting("NEXUS_STUDIO_TOKEN") or ""
local busy = false
local currentTask = nil

local root = Instance.new("Frame"); root.Size = UDim2.fromScale(1,1); root.BackgroundColor3 = Color3.fromRGB(24,26,31); root.Parent = widget
local pad = Instance.new("UIPadding"); pad.PaddingTop = UDim.new(0,12); pad.PaddingLeft = UDim.new(0,12); pad.PaddingRight = UDim.new(0,12); pad.Parent = root
local layout = Instance.new("UIListLayout"); layout.Padding = UDim.new(0,8); layout.SortOrder = Enum.SortOrder.LayoutOrder; layout.Parent = root
local function label(text,height)
 local x=Instance.new("TextLabel"); x.Size=UDim2.new(1,0,0,height or 28); x.BackgroundTransparency=1; x.TextColor3=Color3.fromRGB(235,238,245); x.TextXAlignment=Enum.TextXAlignment.Left; x.Font=Enum.Font.Gotham; x.TextSize=13; x.TextWrapped=true; x.Text=text; x.Parent=root; return x
end
local function button(text)
 local x=Instance.new("TextButton"); x.Size=UDim2.new(1,0,0,34); x.BackgroundColor3=Color3.fromRGB(54,91,160); x.TextColor3=Color3.new(1,1,1); x.Font=Enum.Font.GothamMedium; x.TextSize=13; x.Text=text; x.Parent=root; return x
end
local function input(placeholder)
 local x=Instance.new("TextBox"); x.Size=UDim2.new(1,0,0,34); x.BackgroundColor3=Color3.fromRGB(39,43,51); x.TextColor3=Color3.new(1,1,1); x.PlaceholderColor3=Color3.fromRGB(155,160,170); x.Font=Enum.Font.Gotham; x.TextSize=13; x.PlaceholderText=placeholder; x.ClearTextOnFocus=false; x.Text=""; x.Parent=root; return x
end
local status=label("Не подключено. Создай код подключения в NEXUS AI.",42)
local codeBox=input("6-значный код из NEXUS AI")
local pairButton=button("Подключить NEXUS")
local taskLabel=label("Ожидание команд…",48)
local runButton=button("Подтвердить и выполнить"); runButton.Visible=false
local rejectButton=button("Отклонить команду"); rejectButton.Visible=false
local function request(method,path,data,auth)
 local headers={["Content-Type"]="application/json"}
 if auth then headers.Authorization="Bearer "..auth end
 local response=HttpService:RequestAsync({Url=BASE..path,Method=method,Headers=headers,Body=data and HttpService:JSONEncode(data) or nil})
 local parsed={}; pcall(function() parsed=HttpService:JSONDecode(response.Body) end)
 if not response.Success then error(parsed.error or ("HTTP "..tostring(response.StatusCode))) end
 return parsed
end
local function report(task,ok,message)
 pcall(function() request("POST","/api/roblox/studio/result",{taskId=task.id,ok=ok,message=message},token) end)
 currentTask=nil; runButton.Visible=false; rejectButton.Visible=false
end
local function execute(task)
 local p=task.params or {}
 ChangeHistoryService:SetWaypoint("Before NEXUS AI change")
 if task.action=="create_part" or task.action=="create_spawn" then
  local part=Instance.new(task.action=="create_spawn" and "SpawnLocation" or "Part"); part.Name=p.name or "NEXUS_Part"; part.Size=Vector3.new(unpack(p.size or {4,4,4})); part.Position=Vector3.new(p.x or 0,p.y or 5,p.z or 0); part.Anchored=true
  if task.action=="create_spawn" then part.Transparency=0.35; part.Color=Color3.fromRGB(70,190,120); part:SetAttribute("NEXUS_Spawn",true) end
  part.Parent=workspace; Selection:Set({part})
 elseif task.action=="create_folder" then
  local parent=game:GetService(p.parent or "Workspace"); local folder=Instance.new("Folder"); folder.Name=p.name or "NEXUS_Folder"; folder.Parent=parent; Selection:Set({folder})
 elseif task.action=="set_part_color" then
  local target=Selection:Get()[1]
  if not target or not target:IsA("BasePart") then error("Выбери BasePart в Explorer или окне сцены.") end
  local c=p.color or {255,255,255}; target.Color=Color3.fromRGB(c[1],c[2],c[3])
 else error("Неизвестная команда: "..tostring(task.action)) end
 ChangeHistoryService:SetWaypoint("After NEXUS AI change")
end
pairButton.MouseButton1Click:Connect(function()
 if busy then return end; busy=true; pairButton.Text="Подключение…"
 local ok,result=pcall(function() return request("POST","/api/roblox/studio/claim",{code=codeBox.Text},nil) end)
 if ok and result.token then token=result.token; plugin:SetSetting("NEXUS_STUDIO_TOKEN",token); status.Text="Подключено к NEXUS AI. Можно отправлять команды."; codeBox.Visible=false; pairButton.Visible=false
 else status.Text="Ошибка подключения: "..tostring(result) end
 pairButton.Text="Подключить NEXUS"; busy=false
end)
runButton.MouseButton1Click:Connect(function()
 if not currentTask then return end
 local task=currentTask; runButton.Text="Выполняю…"; runButton.Active=false
 local ok,err=pcall(function() execute(task) end)
 report(task,ok,ok and "Изменения внесены в Roblox Studio." or tostring(err))
 taskLabel.Text=ok and "Готово: "..task.action or "Ошибка: "..tostring(err)
 runButton.Text="Подтвердить и выполнить"; runButton.Active=true
end)
rejectButton.MouseButton1Click:Connect(function() if currentTask then report(currentTask,false,"Пользователь отклонил выполнение.") end; taskLabel.Text="Команда отклонена." end)
openButton.Click:Connect(function() widget.Enabled=not widget.Enabled end)
task.spawn(function()
 while true do
  task.wait(5)
  if token~="" and widget.Enabled and not currentTask and not busy then
   local ok,result=pcall(function() return request("GET","/api/roblox/studio/poll",nil,token) end)
   if ok and result.task then
    currentTask=result.task; taskLabel.Text="Команда от NEXUS: "..tostring(result.task.action).."\nПроверь параметры и подтверди выполнение."
    runButton.Visible=true; rejectButton.Visible=true
   elseif not ok then status.Text="Связь: "..tostring(result) end
  end
 end
end)
